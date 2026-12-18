"""Parallel prefill for short, unpadded-to-left, zero-cache training examples."""

import mlx.core as mx
from mlx_lm.models import gated_delta as delta

reference = delta.gated_delta_ops


def fast(q, k, v, g, beta, state=None, mask=None):
    # With no recurrent history, E_t = beta_t (v_t - sum_{s<t} decay_{ts}
    # <k_t,k_s> E_s). The strictly lower triangular matrix L multiplying
    # earlier innovations is nilpotent, so repeated doubling solves exactly.
    B, S, H, D = q.shape
    assert mask is None and k.shape == q.shape and g.ndim == 3
    q0 = q
    q, k, v = [x.transpose(0, 2, 1, 3).astype(mx.float32) for x in (q, k, v)]
    a = mx.cumsum(mx.log(mx.maximum(g.transpose(0, 2, 1), 1e-36)), axis=-1)
    fade = mx.tril(mx.exp(mx.minimum(0.0, a[..., None] - a[..., None, :])))
    beta = beta.transpose(0, 2, 1)[..., None]
    kt = k.swapaxes(-1, -2)
    p = -mx.tril(fade * (k @ kt), k=-1) * beta
    e = beta * v
    n = 1
    while n < S:
        e = e + p @ e
        n *= 2
        if n < S:
            p = p @ p
    y = (fade * (q @ kt)) @ e
    return y.transpose(0, 2, 1, 3).astype(q0.dtype), None


def verify():
    mx.random.seed(12)
    for n in (12, 65):
        args = [mx.random.normal((2, n, 4, 128), dtype=mx.float32) for i in range(3)]
        args[0], args[1] = delta.normalize_qk(
            args[0], args[1], inv_scale=128**-0.5, eps=1e-6
        )
        args.extend(
            [
                mx.random.uniform(0.4, 1, (2, n, 4)),
                mx.random.uniform(0.05, 1, (2, n, 4)),
            ]
        )

        def ev(fn):
            def fun(*xs):
                return (fn(*xs)[0] ** 2).sum()

            return mx.value_and_grad(fun, argnums=(0, 1, 2, 3, 4))(*args)

        x, dx = ev(reference)
        y, dy = ev(fast)
        errors = [
            float(mx.max(mx.abs(b - a))) for a, b in zip([x] + list(dx), [y] + list(dy))
        ]
        print(n, x.item(), y.item(), errors)
        assert max(errors[1:]) < 1e-4


if __name__ == "__main__":
    verify()
