# Newer free recordings

Clips of these come into the packs as `"raw": "new/<name>"` in `../moves/<set>.json`. The packs hold them already: `rebuild.sh` leaves them as they are there. You need this folder only to cut one anew, or to take another one out of `list.mjs`.

    cd ~/people-work                                  # where rebuild.sh has made tmp/raw and tmp/rawclips
    bash <repo>/library/make/people/sources/fetch.sh piano guitar cyclists     # or vrt vrt3 sam parkour robomocap harmony4d deepdance accad
    node <repo>/library/make/people/sources/make.mjs h1_piano h1_bike_ride     # -> tmp/new; without names: what the jobs ask for and is not there
    node <repo>/library/make/people/more.mjs                                   # -> library/clips/more_*.motions

`list.mjs`: 260 takes, from where to where, what one sees, how good, whose it is and on what terms. `convert.mjs`: any other take: `node convert.mjs jobs.json tmp/new`, its first lines say what a job may hold. `takes.mjs`: how each source is read, and which of its joints is which of ours. The Python files make readable what comes as markers, FBX or pickles.
What sources say of their people (names, ages, dates in file names) stays in the work folder.
