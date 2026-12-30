"""Private pipe worker. The controller owns process lifetime and GPU admission."""
import ctypes
import json
import os
import signal
import sys

ctypes.CDLL(None).prctl(1, signal.SIGKILL, 0, 0, 0)
if os.getppid() != int(sys.argv[2]):
    sys.exit(1)

import torch
from transformers import AutoConfig, AutoModelForCausalLM, AutoTokenizer

path = sys.argv[1]
revision, quant = sys.argv[3:]
from huggingface_hub import snapshot_download
# A pinned, provisioned revision can restart even when the Hub is unavailable.
try:
    path = snapshot_download(path, revision=revision, local_files_only=True)
except FileNotFoundError:
    path = snapshot_download(path, revision=revision,ignore_patterns=["*.gguf","*.onnx","*.h5","*.msgpack","onnx/*"])
tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True)
options = {"local_files_only":True, "torch_dtype":torch.float16, "attn_implementation":"eager"}
embedded = getattr(AutoConfig.from_pretrained(path,local_files_only=True),"quantization_config",None)
if embedded and quant!="auto":
    raise ValueError("Use auto quantization for a pre-quantized Transformers repository")
if quant in ("int4","int8"):
    from transformers import BitsAndBytesConfig
    options["quantization_config"] = BitsAndBytesConfig(load_in_4bit=quant=="int4",load_in_8bit=quant=="int8")
if torch.cuda.device_count()>1 or embedded or quant in ("int4","int8"):
    options["device_map"]="balanced" if torch.cuda.device_count()>1 else {"":0}
model = AutoModelForCausalLM.from_pretrained(path, **options).eval()
if "device_map" not in options:
    model.to("cuda")
with torch.inference_mode():
    model.generate(**tokenizer("Hello", return_tensors="pt").to("cuda"), max_new_tokens=1)
print(json.dumps({"ready": True}), flush=True)
from vram_estimate import workspace_bytes

tokenizer.padding_side = "left"
if tokenizer.pad_token_id is None:
    tokenizer.pad_token = tokenizer.eos_token
reserve = int(os.environ.get("CORTEX_VRAM_RESERVE_MIB","512")) * 2**20

def infer(requests):
    prompts = [tokenizer.apply_chat_template(r["messages"], tokenize=False, add_generation_prompt=True)
               if tokenizer.chat_template else r["messages"][0]["content"] for r in requests]
    tokens = tokenizer(prompts, padding=True, return_tensors="pt")
    width = tokens.input_ids.shape[1]
    budget = requests[0]["max_tokens"]
    estimate = workspace_bytes(model.config,len(prompts),width,budget)
    # Comparing the whole estimate to each GPU is deliberately conservative for sharded weights.
    if width + budget > model.config.max_position_embeddings:
        raise MemoryError("Context limit")
    free = min(torch.cuda.mem_get_info(i)[0] for i in range(torch.cuda.device_count()))
    if estimate + reserve > free:
        torch.cuda.empty_cache()
        if any(estimate+reserve>torch.cuda.mem_get_info(i)[0] for i in range(torch.cuda.device_count())):
            raise MemoryError("VRAM admission limit")
    with torch.inference_mode():
        result = model.generate(**tokens.to(model.device),max_new_tokens=budget,do_sample=False,
                                pad_token_id=tokenizer.pad_token_id)
    texts = tokenizer.batch_decode(result[:,width:],skip_special_tokens=True)
    return [{"choices":[{"message":{"content":t}}],"cortex_batch_size":len(prompts),
             "cortex_workspace_bytes":estimate} for t in texts]

def generate(requests):
    try:
        return infer(requests)
    except (MemoryError,torch.OutOfMemoryError):
        pass
    # Release exception frames before reclaiming memory or retrying a smaller group.
    torch.cuda.empty_cache()
    if len(requests)==1:
        return [{"error":"Insufficient generation memory or context","status":413}]
    mid=len(requests)//2
    return generate(requests[:mid]) + generate(requests[mid:])

for line in sys.stdin:
    try:
        payload = json.loads(line)
        grouped = isinstance(payload,list)
        replies = generate(payload if grouped else [payload])
        reply = replies if grouped else replies[0]
    except Exception:
        reply = {"error":"Inference failed"}
    print(json.dumps(reply), flush=True)
