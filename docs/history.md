# Git history

The main branch imports the six project snapshots from the original Sweety workspace in their original order. The GitHub import commits are labeled with the corresponding source commit IDs; the import does not change the original authorship or dates in the included bundle.

To inspect the untouched original history from a checkout of this repository:

```sh
git clone --branch main docs/sweety-history.bundle sweety-original
git -C sweety-original log --oneline
```
