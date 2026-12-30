"""Additional inference workspace in bytes. Model weights are already resident."""
def workspace_bytes(config, batch, prompt, output, element_bytes=2):
    heads = config.num_attention_heads
    head_dim = getattr(config, "head_dim", None) or config.hidden_size // heads
    kv_heads = getattr(config, "num_key_value_heads", None) or heads
    length = prompt + output
    kv = 2 * config.num_hidden_layers * kv_heads * head_dim * length * element_bytes
    # Eager attention materializes scores and softmax. Allow fp32 temporaries.
    attention = heads * max(prompt * prompt, length) * (4 + element_bytes)
    mlp = prompt * max(config.hidden_size, getattr(config, "intermediate_size", 0) or 0) * 3 * element_bytes
    logits = config.vocab_size * 4
    return batch * (kv + max(attention, mlp) + logits)
