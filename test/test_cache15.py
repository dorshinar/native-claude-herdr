"""Pass 15, the cache (15S3): a pipe, a link, a second name of another file or a folder
under a name in the helper's cache, and a `cache` that is itself a link."""

import hashlib
import io
import json
import os
import stat
import sys
import tempfile
import time
import unittest
from unittest import mock

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import test_bridge as tb  # noqa: E402
import test_daemon24 as t24  # noqa: E402
import test_daemon25 as t25  # noqa: E402

bridge = tb.bridge  # (the tests' own: its state folder is the run's, never the person's)

NOTES = b"# Changelog\n\n## 2.1.328\n\n- a thing\n\n## 2.1.327\n\n- another\n"


def a_state(case, cache=True):
    """A state folder of the test's own, with its cache made or not: where it is."""
    state = tempfile.mkdtemp(prefix="mc-c15-state-")
    if cache:
        os.makedirs(os.path.join(state, "cache"))
    patch = mock.patch.object(bridge, "STATE", state)
    patch.start()
    case.addCleanup(patch.stop)
    return state


def his_folder(**files):
    """A folder of the person's with files of his in it: where it is."""
    his = tempfile.mkdtemp(prefix="mc-c15-his-")
    os.chmod(his, 0o755)
    for name, words in files.items():
        with open(os.path.join(his, name), "wb") as f:
            f.write(words)
        os.chmod(os.path.join(his, name), 0o644)
    return his


def a_work_folder():
    """A folder worked in, with two files: where it is, and the name its list is kept under."""
    cwd = tempfile.mkdtemp(prefix="mc-c15-cwd-")
    for name in ("alpha.py", "beta.txt"):
        with open(os.path.join(cwd, name), "w"):
            pass
    return cwd, "files-%s.txt" % hashlib.sha1(cwd.encode()).hexdigest()[:16]


def stands(path, what, his=None):
    """Puts a pipe, a folder, a link to a file of his or a second name of it under a name."""
    if what == "pipe":
        os.mkfifo(path)
    elif what == "folder":
        os.mkdir(path)
    else:
        (os.link if what == "second name" else os.symlink)(his, path)


class Answer(io.BytesIO):
    """What `urlopen` gives, for a fetch that goes nowhere."""

    def __enter__(self):
        return self

    def __exit__(self, *a):
        return False


class TheListOfAFoldersFilesInTheCache(unittest.TestCase):
    """15S3: the kept list was read with a bare `open`. A pipe (`mkfifo`) under its name
    made every "@" list's question wait at the open for ever, a python process for each
    pause in the typing; a link or a second name of a file of his was read out as the
    list."""

    def test_nobody_waits_at_a_pipe_and_the_list_is_listed_anew(self):
        cwd, name = a_work_folder()
        path = os.path.join(a_state(self), "cache", name)
        os.mkfifo(path)
        back, raw = t25.came_back(lambda: bridge.files_raw(cwd, trusted=False), path)
        self.assertEqual((back, sorted(bridge.names_of(raw or b""))), (True, ["alpha.py", "beta.txt"]))
        # (And kept from then on, in a file of the cache's own where the pipe stood.)
        with open(os.path.join(cwd, "later.md"), "w"):
            pass
        self.assertEqual((stat.S_ISREG(os.lstat(path).st_mode), bridge.files_raw(cwd, trusted=False)), (True, raw))

    def test_the_question_of_an_at_sign_is_answered(self):
        cwd, name = a_work_folder()
        path = os.path.join(a_state(self), "cache", name)
        os.mkfifo(path)
        for args, gives in (({"cwd": cwd, "query": "alp"}, {"items": ["alpha.py"]}), ({"cwd": cwd, "warm": True}, {"count": 2})):
            with self.subTest(args=args):
                self.assertEqual(t25.came_back(lambda: tb.said(bridge.cmd_files, args), path), (True, gives))

    def test_what_is_not_the_caches_own_file_is_not_read_out_as_the_list(self):
        for what in ("link", "second name"):
            with self.subTest(what=what):
                cwd, name = a_work_folder()
                path = os.path.join(a_state(self), "cache", name)
                his = his_folder(secret=b"his words\nand more of them")
                stands(path, what, os.path.join(his, "secret"))
                was = t24.as_it_is(his)
                self.assertEqual(sorted(bridge.names_of(bridge.files_raw(cwd, max_age=86400, trusted=False))), ["alpha.py", "beta.txt"])
                self.assertEqual(t24.as_it_is(his), was)
                found = os.lstat(path)
                self.assertEqual((stat.S_ISREG(found.st_mode), found.st_nlink, stat.S_IMODE(found.st_mode)), (True, 1, 0o600))

    def test_a_folder_under_its_name_leaves_no_list_behind_at_every_asking(self):
        cwd, name = a_work_folder()
        state = a_state(self)
        os.mkdir(os.path.join(state, "cache", name))
        for _ in range(2):
            self.assertEqual(sorted(bridge.names_of(bridge.files_raw(cwd, trusted=False))), ["alpha.py", "beta.txt"])
        self.assertEqual(os.listdir(os.path.join(state, "cache")), [name])

    def test_a_list_of_its_own_is_read_as_ever_while_it_is_young(self):
        """(The other side: the cache still saves the listing.)"""
        cwd, name = a_work_folder()
        path = os.path.join(a_state(self, cache=False), "cache", name)
        first = bridge.files_raw(cwd, trusted=False)
        with open(os.path.join(cwd, "later.md"), "w"):
            pass
        self.assertEqual(bridge.files_raw(cwd, trusted=False), first)
        old = time.time() - 300
        os.utime(path, (old, old))
        self.assertEqual(sorted(bridge.names_of(bridge.files_raw(cwd, trusted=False))), ["alpha.py", "beta.txt", "later.md"])
        # (Not while a cache that is no link is taken for one: nothing would be kept.)
        with open(path, "rb") as f:
            self.assertIn(b"later.md", f.read())


class ACacheThatIsALink(unittest.TestCase):
    """15S3: with `cache` itself a link, the list of a folder's files, the count of a
    folder's prompts and the fetched release notes were written into the folder it
    names, and a file of his there under the temporary's name was removed first."""

    def linked(self, **files):
        state = a_state(self, cache=False)
        his = his_folder(**files)
        os.symlink(his, os.path.join(state, "cache"))
        return his, t24.as_it_is(his)

    def test_the_list_is_listed_at_every_asking_and_written_nowhere(self):
        cwd, name = a_work_folder()
        his, was = self.linked(**{"%s.%d" % (name, os.getpid()): b"a file of his under the temporary's name", name: b"not/a/list"})
        self.assertEqual(sorted(bridge.names_of(bridge.files_raw(cwd, max_age=86400, trusted=False))), ["alpha.py", "beta.txt"])
        with open(os.path.join(cwd, "later.md"), "w"):
            pass
        self.assertEqual(tb.said(bridge.cmd_files, {"cwd": cwd, "query": "lat"}), {"items": ["later.md"]})
        self.assertEqual(t24.as_it_is(his), was)

    def test_the_release_notes_are_not_fetched_into_it(self):
        his, was = self.linked(**{"changelog.md": b"## 9.9.9\n\n- his own notes\n"})
        config = tempfile.mkdtemp(prefix="mc-c15-config-")
        asked = []
        import urllib.request
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}), \
                mock.patch.object(urllib.request, "urlopen", lambda *a, **k: asked.append(a) or Answer(NOTES)):
            said = tb.said(bridge.cmd_notes, {"fetch": True})
        link = os.path.join(bridge.STATE, "cache")
        self.assertEqual(said, {"missing": True, "fetch_error": "%s is a symlink, and my-claude serves nothing through one: remove it" % link})
        self.assertEqual((asked, t24.as_it_is(his)), ([], was))

    def test_a_folders_prompts_are_counted_and_the_count_written_nowhere(self):
        his, was = self.linked()
        cwd, config, _ = a_conversation()
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}):
            said = tb.said(bridge.cmd_sessions, {"cwd": cwd})
        self.assertEqual(([s["turns"] for s in said["sessions"]], t24.as_it_is(his)), ([2], was))


def a_conversation():
    """A folder with one conversation of two prompts in a Claude Code's own folder:
    the folder, Claude Code's, and a count of 99 prompts that holds for the file as it
    stands (its place and mark are right)."""
    cwd = tempfile.mkdtemp(prefix="mc-c15-cwd-")
    config = tempfile.mkdtemp(prefix="mc-c15-config-")
    folder = os.path.join(config, "projects", bridge.project_slug(cwd))
    os.makedirs(folder)
    rows = b"".join(json.dumps({"type": "user", "uuid": "u%d" % n, "cwd": cwd, "message": {"role": "user", "content": "prompt %d" % n}},
                               separators=(",", ":")).encode() + b"\n" for n in (1, 2))
    with open(os.path.join(folder, "one.jsonl"), "wb") as f:
        f.write(rows)
    return cwd, config, {"one.jsonl": [99, len(rows), hashlib.sha1(rows[-64:]).hexdigest()[:16]]}


class TheCountOfAFoldersPrompts(unittest.TestCase):
    """15S3, the same look at the cache's third file: how far each conversation's
    prompts were counted was read wherever a link under its name led."""

    def record(self, config, cwd):
        folder = os.path.join(config, "projects", bridge.project_slug(cwd))
        return os.path.join(bridge.STATE, "cache", "prompts-%s.json" % hashlib.sha1(folder.encode()).hexdigest()[:16])

    def turns(self, config, cwd):
        with mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config}):
            return [s["turns"] for s in tb.said(bridge.cmd_sessions, {"cwd": cwd})["sessions"]]

    def test_a_count_is_not_read_through_a_link_or_a_second_name(self):
        for what in ("link", "second name"):
            with self.subTest(what=what):
                a_state(self)
                cwd, config, count = a_conversation()
                his = his_folder(counts=json.dumps(count).encode())
                path = self.record(config, cwd)
                stands(path, what, os.path.join(his, "counts"))
                was = t24.as_it_is(his)
                self.assertEqual((self.turns(config, cwd), t24.as_it_is(his)), ([2], was))
                found = os.lstat(path)
                self.assertEqual((stat.S_ISREG(found.st_mode), found.st_nlink), (True, 1))

    def test_a_count_of_its_own_is_read_as_ever(self):
        """(The other side: a kept count is what the listing goes on from.)"""
        a_state(self)
        cwd, config, count = a_conversation()
        path = self.record(config, cwd)
        with open(path, "w") as f:
            json.dump(count, f)
        self.assertEqual(self.turns(config, cwd), [99])
        os.unlink(path)
        self.assertEqual(self.turns(config, cwd), [2])
        with open(path) as f:
            self.assertEqual(json.load(f)["one.jsonl"][:2], [2, count["one.jsonl"][1]])


class TheReleaseNotesInTheCache(unittest.TestCase):
    """15S3: both copies of the release notes were read with a bare `open`: a pipe
    under either name held whoever asked for the notes for ever."""

    def copies(self):
        """A state folder and a Claude Code's own: the name of the fetched copy, and of
        Claude Code's."""
        state = a_state(self)
        config = tempfile.mkdtemp(prefix="mc-c15-config-")
        os.makedirs(os.path.join(config, "cache"))
        patch = mock.patch.dict(os.environ, {"CLAUDE_CONFIG_DIR": config})
        patch.start()
        self.addCleanup(patch.stop)
        return os.path.join(state, "cache", "changelog.md"), os.path.join(config, "cache", "changelog.md")

    def test_nobody_waits_at_a_pipe_under_the_fetched_copy(self):
        """(And Claude Code's own copy is read through a link: its folder is another's.)"""
        mine, claudes = self.copies()
        os.mkfifo(mine)
        his = his_folder(notes=NOTES)
        os.symlink(os.path.join(his, "notes"), claudes)
        back, said = t25.came_back(lambda: tb.said(bridge.cmd_notes, {}), mine)
        self.assertEqual((back, (said or {}).get("where"), (said or {}).get("count")), (True, "claude", 2))
        self.assertTrue(said["text"].startswith("## 2.1.328\n"))
        self.assertEqual(said["at"], int(os.path.getmtime(claudes) * 1000))
        # (A fetch puts the notes where the pipe stood, and they are read from there.)
        import urllib.request
        with mock.patch.object(urllib.request, "urlopen", lambda *a, **k: Answer(b"## 2.1.329\n\n- newer\n\n" + NOTES)):
            back, said = t25.came_back(lambda: tb.said(bridge.cmd_notes, {"fetch": True}), mine)
        self.assertEqual((back, (said or {}).get("where"), (said or {}).get("count"), (said or {}).get("fetch_error")), (True, "fetched", 3, None))
        self.assertTrue(stat.S_ISREG(os.lstat(mine).st_mode))

    def test_nobody_waits_at_a_pipe_under_claude_codes_copy(self):
        mine, claudes = self.copies()
        os.mkfifo(claudes)
        self.assertEqual(t25.came_back(lambda: tb.said(bridge.cmd_notes, {}), claudes), (True, {"missing": True}))
        self.assertEqual(t25.came_back(lambda: bridge.note_sections(claudes), claudes), (True, None))

    def test_the_fetched_copy_is_not_read_through_a_link_or_a_second_name(self):
        for what in ("link", "second name"):
            with self.subTest(what=what):
                mine, claudes = self.copies()
                his = his_folder(notes=b"## 9.9.9\n\n- his own words\n")
                stands(mine, what, os.path.join(his, "notes"))
                self.assertEqual(tb.said(bridge.cmd_notes, {}), {"missing": True})
                self.assertIsNone(bridge.note_sections(mine, True))


class Quiet:
    """What `Daemon.user_frame` reads and tells, and nothing else."""
    session_id = None

    def __init__(self):
        self.told = []

    def note(self, kind, **more):
        self.told.append(more.get("text"))


class APictureOfAMessage(unittest.TestCase):
    """15S3, the same look at `uploads`: a message's picture was read with a bare
    `open`, and a pipe under its name there held the message for ever."""

    def test_nobody_waits_at_a_pipe_and_a_picture_is_read_through_a_link(self):
        uploads = os.path.join(a_state(self, cache=False), "uploads")
        os.makedirs(uploads)
        pipe, linked = os.path.join(uploads, "shot.png"), os.path.join(uploads, "his.png")
        os.mkfifo(pipe)
        os.symlink(os.path.join(his_folder(**{"own.png": b"\x89PNG his"}), "own.png"), linked)
        d = Quiet()
        back, made = t25.came_back(lambda: bridge.Daemon.user_frame(d, {"text": "look", "images": [pipe, linked]}), pipe)
        self.assertEqual((back, [part["type"] for part in (made or {"message": {"content": []}})["message"]["content"]]), (True, ["image", "text"]))
        self.assertEqual(made["message"]["content"][0]["source"]["data"], "iVBORyBoaXM=")
        self.assertEqual(len(d.told), 1)
        self.assertTrue(d.told[0].startswith("cannot read picture %s: " % pipe), d.told)


if __name__ == "__main__":
    unittest.main()
