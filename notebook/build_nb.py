"""Percent-format cukup.py -> executed cukup.ipynb. Usage: python build_nb.py [--no-run]"""
import nbformat as nbf, re, sys, os, pathlib
here = pathlib.Path(__file__).parent; src = (here/"cukup.py").read_text()
nb = nbf.v4.new_notebook(); nb.metadata.kernelspec = {"name": "python3", "display_name": "Python 3", "language": "python"}
for i, part in enumerate(re.split(r"^# %%", src, flags=re.M)[1:]):
    head, _, body = part.partition("\n")
    if "[markdown]" in head: c = nbf.v4.new_markdown_cell("\n".join(l[2:] if l.startswith("# ") else l[1:] for l in body.strip().splitlines()))
    else: c = nbf.v4.new_code_cell(body.strip())
    c["id"] = f"cell-{i:02d}"; nb.cells.append(c)
if "--no-run" not in sys.argv:
    from nbclient import NotebookClient
    os.environ.setdefault("CUKUP_OUT", str((here/"../app/models").resolve()))
    NotebookClient(nb, timeout=1500, kernel_name="python3").execute()
nbf.write(nb, here/"cukup.ipynb"); print("wrote", here/"cukup.ipynb")
