#!/usr/bin/env python3
# Loader that prints the posts, the projects and the profile of data/ as JSON for the page generator
import argparse, json, os, sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from content import ContentError, DATA, load_posts, load_profile, load_projects


def main(argv=None):
    ap = argparse.ArgumentParser(description='Print the posts, the projects and the profile of data/ as JSON.')
    ap.add_argument('--posts', default=os.path.join(DATA, 'posts'))
    ap.add_argument('--projects', default=os.path.join(DATA, 'projects'))
    ap.add_argument('--profile', default=os.path.join(DATA, 'profile.json'))
    a = ap.parse_args(argv)
    try:
        data = {'posts': load_posts(a.posts), 'projects': load_projects(a.projects), 'profile': load_profile(a.profile)}
    except ContentError as e:
        data = {'error': str(e)}
    sys.stdout.write(json.dumps(data, ensure_ascii=False))


if __name__ == '__main__':
    main()
