# Branch 2 online
Play at https://trapdoor-chess-playtest.chbuike-onui-4202.chatgpt.site/

Main and Branch 2 are the only live engine choices. Branch 2 uses tuned 750/42 with evacuation safety and a non-castling preference when other legal moves exist. Castling remains legal for people and Main. Safety tries to preserve the king's route, not guarantee escape once trapped. Earlier native benchmark reports describe the exact earlier engines and do not claim Elo for this update.
The board keeps a fixed 8×8 geometry when the perimeter drops and uses credited Wikimedia artwork.
Build catalog entries with pinned engine/source hashes. Add a reviewed branch-head alias in the deployed catalog only after reconciling the public GitHub ref with the tested artifact. Preserve exact historical IDs in replays rather than rewriting them after merges or branch deletion.
