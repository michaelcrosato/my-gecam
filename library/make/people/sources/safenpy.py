"""Reads .npy/.pkl files with pickled dicts of arrays without letting them run anything: only numpy's own rebuilders are allowed."""
import pickle, io, numpy as np
OK = {('numpy.core.multiarray', '_reconstruct'), ('numpy._core.multiarray', '_reconstruct'), ('numpy', 'ndarray'), ('numpy', 'dtype'), ('numpy.core.multiarray', 'scalar'), ('numpy._core.multiarray', 'scalar'), ('numpy._core.numeric', '_frombuffer'), ('numpy.core.numeric', '_frombuffer'), ('collections', 'OrderedDict'), ('_codecs', 'encode')}
class U(pickle.Unpickler):
    def find_class(self, m, n):
        if (m, n) not in OK and not (m.startswith('numpy.dtypes')): raise pickle.UnpicklingError(f'not allowed: {m}.{n}')
        if m.startswith('numpy.core'): m = m.replace('numpy.core', 'numpy._core')
        return super().find_class(m, n)
def load_pkl(b, **k): return U(io.BytesIO(b), **k).load()
def load_npy(path):
    b = open(path, 'rb').read(); f = io.BytesIO(b); v = np.lib.format.read_magic(f); shape, fo, dt = (np.lib.format.read_array_header_1_0 if v[0] == 1 else np.lib.format.read_array_header_2_0)(f)
    if not dt.hasobject: f.seek(0); return np.load(f, allow_pickle=False)
    a = U(f).load(); return a.item() if getattr(a, 'shape', None) == () else a
