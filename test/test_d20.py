"""Pass 20, the daemon's items.

20Q1: a schedule that comes again and again, made by an answer that names no age
(`maxAgeMs`), lives seven days in Claude Code 2.1.330 as in 2.1.328 (an absent age is
604800000 there); 2.1.330 names the age of every such job, so only an answer 2.1.328
wrote names none. 19Q1 held such a job thirty days. Thirty stay for "never" (0), for an
age that is none, and for a job first heard of in a list (which names no age).

20D3: an age had no upper bound: `maxAgeMs` of 1e18 held the daemon's `scheduled` for
ever. A year at most.
Run: timeout 200 python3 -m unittest discover -s test -p 'test_d20.py' -v
"""
import unittest
from unittest import mock

import test_bridge as tb
import test_daemon8 as t8

bridge = tb.bridge


class TheAgeOfAScheduleWhoseAnswerNamesNone(unittest.TestCase):
    """20Q1, 20D3."""

    HOUR, DAY = t8.HOUR, t8.DAY
    OLD = {"id": "0a1b2c3d", "humanSchedule": "every hour", "recurring": True, "durable": False}  # as 2.1.328 answers
    NEW = dict(OLD, maxAgeMs=2592000000)  # as 2.1.330 answers

    def held(self, answer, made, tool="CronCreate"):
        wakes = bridge.Wakes()
        wakes.schedule_said(tool, answer, at=made)
        return wakes

    def on_day(self, wakes, made, day):
        with mock.patch.object(bridge, "now_ms", lambda: made + int(day * self.DAY)):
            scheduled = wakes.scheduled
        return scheduled, bridge.should_reap(45 * 60, "idle", None, 0, scheduled, None)

    def test_the_two_numbers(self):
        self.assertEqual((bridge.SCHEDULE_AGE_S * 1000, bridge.SCHEDULE_HELD_S * 1000), (604800000, 2592000000))
        self.assertEqual(bridge.SCHEDULE_MOST_S, 365 * 24 * 3600)

    def test_an_answer_that_names_no_age_is_seven_days(self):
        made = bridge.now_ms()
        self.assertEqual(bridge.schedule_age(self.OLD), 7 * self.DAY)
        self.assertEqual(self.held(self.OLD, made).until, {"0a1b2c3d": made + 7 * self.DAY})
        kept, reaped = (True, False), (False, True)
        wakes = self.held(self.OLD, made)
        self.assertEqual([self.on_day(wakes, made, day) for day in (1, 6.9, 7.1, 29.9)], [kept, kept, reaped, reaped])
        # 2.1.330's own answer names thirty days: by its word.
        wakes = self.held(self.NEW, made)
        self.assertEqual([self.on_day(wakes, made, day) for day in (6.9, 7.1, 29.9, 30.1)], [kept, kept, kept, reaped])

    def test_never_and_an_age_that_is_none_are_thirty_days(self):
        made = bridge.now_ms()
        for said in (0, 0.0, "never", None, True, -5, [5], float("nan"), float("inf")):
            self.assertEqual(self.held(dict(self.OLD, maxAgeMs=said), made).until, {"0a1b2c3d": made + 30 * self.DAY}, repr(said))

    def test_a_job_first_heard_of_in_a_list_is_thirty_days(self):
        made = bridge.now_ms()
        listed = {"jobs": [{"id": "77777777", "cron": "0 9 * * *", "prompt": "p", "recurring": True},
                           {"id": "88888888", "cron": "0 9 * * *", "prompt": "p", "recurring": True, "maxAgeMs": 2 * self.DAY}]}
        self.assertEqual(self.held(listed, made, "CronList").until, {"77777777": made + 30 * self.DAY, "88888888": made + 2 * self.DAY})
        self.assertEqual(bridge.schedule_age({"id": "77777777"}, listed=True), 30 * self.DAY)
        # One the daemon knows keeps its time: seven days after 2.1.328's answer.
        wakes = self.held(self.OLD, made)
        wakes.schedule_said("CronList", {"jobs": [dict(self.OLD, cron="0 * * * *", prompt="x")] + listed["jobs"]}, at=made + 3 * self.DAY)
        self.assertEqual(wakes.until, {"0a1b2c3d": made + 7 * self.DAY, "77777777": made + 33 * self.DAY, "88888888": made + 5 * self.DAY})

    def test_a_conversation_picked_up_reads_seven_days_from_an_answer_of_the_older_build(self):
        import shutil
        import tempfile
        now = bridge.now_ms()
        for n, (made, stands) in enumerate(((now - 6 * self.DAY, True), (now - 8 * self.DAY, False))):
            cwd = tempfile.mkdtemp(prefix="mc-test-cwd-")
            self.addCleanup(shutil.rmtree, cwd, True)
            self.addCleanup(shutil.rmtree, bridge.os.path.join(bridge.projects_root(), bridge.project_slug(cwd)), True)
            slot = "d20q1a%d" % n
            tb.transcript("sess-" + slot, cwd, t8.Kept().call("toolu_c1", "CronCreate", self.OLD, made, cron="0 * * * *").entries)
            with mock.patch.object(bridge, "holder_of", lambda session: None):
                d = tb.a_daemon(slot, cwd=cwd, resume="sess-" + slot)
                self.assertTrue(d.spawn(d.session_id))
            self.assertEqual((d.wakes.until, d.wakes.scheduled, d.meta()["scheduled"]), ({"0a1b2c3d": made + 7 * self.DAY}, stands, stands))
            d.state = "idle"
            self.assertEqual(d.rests(), not stands)
            tb.put_away()

    def test_an_age_is_a_year_at_the_most(self):
        made = bridge.now_ms()
        year = 365 * self.DAY
        for said, age in ((364 * self.DAY, 364 * self.DAY), (year, year), (400 * self.DAY, year), (1e18, year), (10 ** 400, year), (1.7e308, year)):
            self.assertEqual(bridge.schedule_age({"maxAgeMs": said}), age, repr(said)[:30])
            self.assertEqual(self.held(dict(self.OLD, maxAgeMs=said), made).until, {"0a1b2c3d": made + age}, repr(said)[:30])
        wakes = self.held(dict(self.OLD, maxAgeMs=1e18), made)
        self.assertEqual([self.on_day(wakes, made, day)[0] for day in (364, 366, 4000)], [True, False, False])
        # In a list too.
        listed = {"jobs": [{"id": "99999999", "recurring": True, "maxAgeMs": 10 ** 400}]}
        self.assertEqual(self.held(listed, made, "CronList").until, {"99999999": made + year})


if __name__ == "__main__":
    unittest.main()
