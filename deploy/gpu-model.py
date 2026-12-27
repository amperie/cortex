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
from transformers import AutoModelForCausalLM, AutoTokenizer

path = sys.argv[1]
tokenizer = AutoTokenizer.from_pretrained(path, local_files_only=True)
model = AutoModelForCausalLM.from_pretrained(path, torch_dtype=torch.float16,
                                            local_files_only=True, attn_implementation="eager").to("cuda").eval()
with torch.inference_mode():
    model.generate(**tokenizer("Hello", return_tensors="pt").to("cuda"), max_new_tokens=1)
print(json.dumps({"ready": True}), flush=True)
for line in sys.stdin:
    try:
        request = json.loads(line)
        messages = request["messages"]
        prompt = (tokenizer.apply_chat_template(messages, tokenize=False, add_generation_prompt=True)
                  if tokenizer.chat_template else messages[0]["content"])
        tokens = tokenizer(prompt, return_tensors="pt").to("cuda")
        with torch.inference_mode():
            result = model.generate(**tokens, max_new_tokens=request["max_tokens"], do_sample=False)
        text = tokenizer.decode(result[0, tokens.input_ids.size(1):], skip_special_tokens=True)
        reply = {"choices": [{"message": {"content": text}}]}
    except Exception:
        reply = {"error": "Inference failed"}
    print(json.dumps(reply), flush=True)
