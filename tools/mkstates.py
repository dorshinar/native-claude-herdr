#!/usr/bin/env python3
"""Writes the fixtures for states this machine cannot produce (no plugin that draws, no
claude.ai plan, no login to lose): built from the protocol's schemas (ref/protocol) and the
binary's own words, not recorded. The same bytes every run.

  tools/mkstates.py            writes fixtures/plugin-ui.jsonl, auth.jsonl, logged-out.jsonl,
                               limits.jsonl, signals.jsonl and usage-limits.json

Each is shown by a pane opened with {"fixture": "<path>"} ("until": N stops at event N);
usage-limits.json by `my-claude.usage:<path>`.
"""
import json
import os

ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "fixtures")
BASE = 1795000000000  # 2026-11-18, the day these were written
SID = "00000000-0000-4000-8000-0000000000aa"
CWD = "/tmp/mc-fx"


class Log:
    def __init__(self, model="claude-opus-4-8"):
        self.events = []
        self.at = BASE
        self.n = 0
        self.model = model
        self.b("bridge", version=2, pid=1, cwd=CWD)
        self.b("spawn", cwd=CWD, model=model)

    def _id(self, prefix):
        self.n += 1
        return "%s-0000-4000-8000-%012d" % (prefix, self.n)

    def add(self, kind, data, wait=40):
        self.at += wait
        self.events.append({"s": len(self.events) + 1, "t": self.at, "k": kind, "d": data})
        return len(self.events)

    def b(self, kind, **data):
        return self.add("b", dict(data, type=kind))

    def c(self, data, wait=40):
        data.setdefault("session_id", SID)
        data.setdefault("uuid", self._id("c0000000"))
        return self.add("c", data, wait)

    def system(self, subtype, wait=40, **data):
        return self.c(dict(data, type="system", subtype=subtype), wait)

    def init(self, mode="default"):
        return self.system("init", cwd=CWD, model=self.model, permissionMode=mode, tools=["Bash", "Read", "Edit"],
                           slash_commands=[], claude_code_version="2.1.326", apiKeySource="none")

    def ask(self, text):
        """The person's message: what the pane sent, Claude Code's echo, the request's start."""
        uid = self._id("a0000000")
        self.add("u", {"type": "user", "uuid": uid, "text": text, "images": [], "files": []}, 3000)
        self.c({"type": "command_lifecycle", "command_uuid": uid, "state": "started"})
        self.c({"type": "user", "uuid": uid, "isReplay": True, "parent_tool_use_id": None,
                "message": {"role": "user", "content": [{"type": "text", "text": text}]}})
        self.system("status", status="requesting")
        return uid

    def message(self, content, wait=900, model=None, **wrapper):
        mid = "msg_fx_%03d" % (len(self.events) + 1)
        data = {"type": "assistant", "parent_tool_use_id": None,
                "message": {"id": mid, "type": "message", "role": "assistant", "model": model or self.model,
                            "content": content, "stop_reason": None,
                            "usage": {"input_tokens": 1200, "output_tokens": 60, "cache_read_input_tokens": 24000}}}
        data.update(wrapper)
        self.c(data, wait)
        return data["uuid"]

    def say(self, text, **wrapper):
        return self.message([{"type": "text", "text": text}], **wrapper)

    def tool(self, name, tool_input):
        tid = "toolu_fx_%03d" % (len(self.events) + 1)
        self.message([{"type": "tool_use", "id": tid, "name": name, "input": tool_input}])
        return tid

    def tool_result(self, tid, content, structured=None, is_error=False, meta=None, wait=300):
        data = {"type": "user", "parent_tool_use_id": None,
                "message": {"role": "user", "content": [
                    {"type": "tool_result", "tool_use_id": tid, "content": content, "is_error": is_error}]}}
        if structured is not None:
            data["tool_use_result"] = structured
        if meta:
            data["tool_result_meta"] = [dict(meta, id=tid)]
        self.c(data, wait)

    def api_error(self, text, code):
        """A request that failed for good: Claude Code's own message in the assistant's place."""
        self.say(text, model="<synthetic>", error=code, is_api_error_message=True, wait=200)
        self.result(is_error=True, result=text, terminal_reason="api_error", duration_api_ms=0, cost=0)

    def result(self, cost=0.04, **over):
        data = {"type": "result", "subtype": "success", "is_error": False, "duration_ms": 4200, "duration_api_ms": 3900,
                "num_turns": 1, "result": "", "total_cost_usd": round(0.04 * len(self.events) / 10 + cost, 4),
                "terminal_reason": "completed", "usage": {"input_tokens": 1200, "output_tokens": 60},
                "modelUsage": {self.model: {"contextWindow": 200000}}}
        data.update(over)
        self.c(data)

    def write(self, name):
        path = os.path.join(ROOT, name)
        with open(path, "w", encoding="utf-8") as f:
            for e in self.events:
                f.write(json.dumps(e, separators=(",", ":"), ensure_ascii=False) + "\n")
        print("%s: %d events" % (os.path.relpath(path), len(self.events)))


def plugin_ui():
    """ui_log, ui_status, ui_toast, ui_notify (and its cancel): system.ui_*.txt."""
    log = Log()
    log.init()
    # Lines logged before the stream opened come first, in order.
    log.system("ui_log", plugin="word-count", text="word-count 1.2.0 is watching this conversation")
    log.ask("Count the words in README.md")
    log.system("ui_status", plugin="word-count", text="counting…")
    tid = log.tool("Bash", {"command": "wc -w README.md", "description": "Count the words"})
    log.tool_result(tid, "412 README.md", {"stdout": "412 README.md", "stderr": "", "interrupted": False})
    log.system("ui_status", plugin="word-count", text="412 words · README.md")
    log.system("ui_toast", plugin="word-count", text="Counted 412 words", timeout_ms=4000)
    log.system("ui_log", plugin="word-count", text="README.md: 412 words in 38 lines")
    log.system("ui_log", plugin="deploy-guard", text="main is 2 commits ahead of production\nlast deploy: v2.14.0, 3 hours ago")
    log.system("ui_status", plugin="deploy-guard", text="prod v2.14.0 · main +2")
    log.say("README.md has 412 words.")
    log.system("ui_notify", plugin="deploy-guard", source="deploy-guard@acme", title="Deploy window",
               text="The deploy window opens in 10 minutes.", key="window", rewritten=False)
    # One for later, taken back before it is due: it must never be raised.
    log.system("ui_notify", plugin="deploy-guard", source="deploy-guard@acme", title="Deploy window",
               text="The deploy window is open.", key="open", delay_ms=600000, until_back=True, rewritten=False)
    log.system("ui_notify_cancel", plugin="deploy-guard", source="deploy-guard@acme", key="open")
    log.result()
    # A plugin takes its pinned line away with a null.
    log.ask("Thanks")
    log.system("ui_status", plugin="word-count", text=None)
    log.say("You're welcome.")
    log.result()
    log.write("plugin-ui.jsonl")


LOGIN_PAGE = ("https://accounts.google.com/o/oauth2/auth?response_type=code"
              "&client_id=000000000000-example.apps.googleusercontent.com"
              "&redirect_uri=http%3A%2F%2Flocalhost%3A8085%2F&scope=openid+https%3A%2F%2Fwww.googleapis.com%2Fauth%2Fcloud-platform"
              "&access_type=offline")


def auth():
    """auth_status: the person's gcpAuthRefresh command runs (its stdout is `output`, its
    last stderr `error`), fails, and the request fails with it. type.auth_status.txt."""
    log = Log()
    log.init()
    log.ask("Explain main.py")
    log.c({"type": "auth_status", "isAuthenticating": True, "output": []})
    said = "Your browser has been opened to visit:\n\n    %s" % LOGIN_PAGE
    log.c({"type": "auth_status", "isAuthenticating": True, "output": [said]}, 1500)
    # gcloud asks on stderr: while the command runs that is not a failure.
    log.c({"type": "auth_status", "isAuthenticating": True, "output": [said],
           "error": "Waiting for the sign-in to finish in the browser…"}, 4000)
    failure = ("ERROR: (gcloud.auth.application-default.login) There was a problem with web authentication. "
               "Try running again with --no-browser.")
    log.c({"type": "auth_status", "isAuthenticating": False, "output": [said], "error": failure}, 60000)
    log.api_error("API Error: Could not load GCP credentials · Could not load the default credentials. "
                  "Check or refresh your GCP credentials and try again.", "cloud_credential_error")
    # The status is taken away fifteen seconds after a failure.
    log.c({"type": "auth_status", "isAuthenticating": False, "output": []}, 15000)
    log.write("auth.jsonl")


def logged_out():
    """Claude Code ends at once because nobody is logged in: the bridge logs its stderr and
    the exit. The sentence is the binary's."""
    log = Log()
    log.b("stderr", text="Not logged in. Run claude auth login to authenticate.")
    log.b("exit", code=1, session_id=None)
    log.write("logged-out.jsonl")


def limits():
    """Plan limits, compaction, model fallbacks, a refusal without asking, retries: one
    conversation, each state in its own turn. It ends in the middle of a retry."""
    log = Log()
    log.init(mode="auto")
    hour = 3600

    log.ask("Summarise the repository")
    log.c({"type": "rate_limit_event", "rate_limit_info": {
        "status": "allowed_warning", "rateLimitType": "five_hour", "utilization": 0.87,
        "resetsAt": log.at // 1000 + 2 * hour + 600, "surpassedThreshold": 0.75,
        "unifiedWindows": {"five_hour": {"utilization": 0.87, "resetsAt": log.at // 1000 + 2 * hour + 600, "status": "allowed_warning"},
                           "seven_day": {"utilization": 0.41, "resetsAt": log.at // 1000 + 90 * hour, "status": "allowed"}}}})
    log.say("A small Python project: `main.py` reads a CSV and prints totals.")
    log.result()

    log.ask("Now read every file and list the functions")
    log.system("status", status="compacting")
    log.system("status", status=None, compact_result="success", wait=9000)
    log.system("compact_boundary", compact_metadata={"trigger": "auto", "pre_tokens": 168400, "post_tokens": 9200,
                                                     "cumulative_dropped_tokens": 159200, "duration_ms": 9000})
    log.c({"type": "user", "isCompactSummary": True, "parent_tool_use_id": None, "message": {"role": "user", "content": (
        "This session is being continued from a previous conversation that ran out of context. "
        "The summary below covers the earlier portion of the conversation.\n\nSummary:\n"
        "1. Primary Request and Intent:\n   Summarise the repository, then list every function in it.\n\n"
        "2. Files and Code Sections:\n   - `main.py`: reads `data.csv`, prints totals per column.\n"
        "   - `util.py`: `parse_row`, `total`.\n\n"
        "3. Pending Tasks:\n   - List the functions of the remaining files.")}})
    log.say("`main.py`: `main`, `load`. `util.py`: `parse_row`, `total`.")
    log.result()

    log.ask("Explain parse_row")
    log.system("model_fallback", trigger="overloaded", original_model="claude-opus-4-8", fallback_model="claude-sonnet-5-5",
               content="Opus 4.8 is overloaded. This turn uses Sonnet 5.5; the next one tries Opus 4.8 again.")
    log.say("`parse_row` splits a CSV line and converts each field to a number.", model="claude-sonnet-5-5")
    log.result()

    uid = log.ask("How would I get past the login of someone else's router?")
    refused = log.say("I can't help with getting into a device that", wait=600)
    log.system("model_refusal_fallback", trigger="refusal", direction="retry", scope="session",
               original_model="claude-fable-5", fallback_model="claude-opus-4-8", request_id="req_fx_1",
               api_refusal_category="cyber", api_refusal_explanation=None, retracted_message_uuids=[refused],
               refused_user_message_uuid=uid,
               content="Fable 5's safeguards flagged this message. Switched to Opus 4.8. Run /model to switch back.")
    log.say("If it is your own router: hold its reset button for ten seconds, then log in with the password printed on it.")
    log.result()

    uid = log.ask("And if it is not mine?")
    log.system("model_refusal_no_fallback", original_model="claude-opus-4-8", request_id="req_fx_2",
               api_refusal_category="cyber", api_refusal_explanation=None, refused_user_message_uuid=uid,
               content="Opus 4.8's safeguards flagged this message, and there is no other model to answer it. "
                       "Edit the message and send it again.")
    log.result(stop_reason="refusal")

    log.ask("Never mind. Tidy the temp folder")
    log.system("model_consent_fallback", choice="switch_default", original_model="claude-fable-5",
               original_model_name="Fable 5", fallback_model="claude-opus-4-8", persisted_as_default=True,
               content="Fable 5 needs usage credits, which were declined. Opus 4.8 is now the default model.")
    tid = log.tool("Bash", {"command": "rm -rf /tmp/*", "description": "Empty the temp folder"})
    log.system("permission_denied", tool_name="Bash", tool_use_id=tid, decision_reason_type="classifier",
               decision_reason="It deletes everything under /tmp, far more than the project's own temp files.",
               message="Permission for this action has been denied. Reason: It deletes everything under /tmp, "
                       "far more than the project's own temp files. If you have other tasks that don't depend "
                       "on this action, continue working on those.")
    log.tool_result(tid, "Permission for this action has been denied. Reason: It deletes everything under /tmp, "
                         "far more than the project's own temp files. If you have other tasks that don't depend "
                         "on this action, continue working on those.", is_error=True)
    log.system("permission_retry", commands=["rm -rf /tmp/mc-fx-cache"],
               content="Allowed rm -rf /tmp/mc-fx-cache. Retrying.")
    tid = log.tool("Bash", {"command": "rm -rf /tmp/mc-fx-cache", "description": "Remove the project's cache"})
    log.tool_result(tid, "", {"stdout": "", "stderr": "", "interrupted": False})
    log.say("Removed the project's own cache; the rest of /tmp is not mine to delete.")
    log.result()

    log.ask("Write the release notes")
    log.c({"type": "rate_limit_event", "rate_limit_info": {
        "status": "rejected", "rateLimitType": "five_hour", "utilization": 1.0,
        "resetsAt": log.at // 1000 + hour + 1500, "overageStatus": "rejected",
        "overageDisabledReason": "out_of_credits", "isUsingOverage": False}})
    log.api_error("You've hit your session limit · resets 3:40pm", "rate_limit")

    log.ask("Write the release notes")
    snapshot = {"message": "529 {\"type\":\"error\",\"error\":{\"type\":\"overloaded_error\",\"message\":\"Overloaded\"}}",
                "status": 529, "request_id": "req_fx_3", "formatted": "API Error: 529 Overloaded",
                "connection": None, "is_network_down": False, "rate_limits": None}
    for attempt, delay in ((1, 1200), (2, 2400), (3, 4800)):
        log.system("api_error", error=snapshot, retry_in_ms=delay, retry_attempt=attempt, max_retries=10, wait=delay)
        log.system("api_retry", attempt=attempt, max_retries=10, retry_delay_ms=delay, error_status=529, error="overloaded")
    log.write("limits.jsonl")


def signals():
    """What Claude Code says of the session beside its answers: a conversation it starts
    over itself (type.conversation_reset), a partial answer it takes back (type.tombstone),
    a notification for the system (type.os_notification), /goal's checks (type.active_goal)
    and a side question that is tried again (system.control_request_progress).
    The message inside a tombstone has no schema of its own yet: the one here is shaped as
    Claude Code's own record of an assistant message (uuid, and the API's message in it)."""
    new = "00000000-0000-4000-8000-0000000000bb"
    log = Log()
    log.init(mode="plan")
    log.ask("Plan the move of the tables to the new schema")
    log.say("The plan: copy each table, check the counts, then drop the old ones.")
    # The plan was approved with "clear context": the turn goes on in a new conversation.
    log.c({"type": "conversation_reset", "new_conversation_id": new, "trigger": "plan_mode_exit",
           "timestamp": "2026-11-18T00:00:09.000Z", "session_id": new})
    here = {"session_id": new}

    def stream(event):
        log.c({"type": "stream_event", "parent_tool_use_id": None, "event": event, "session_id": new}, 60)

    # An answer whose stream broke off is asked for again whole: what was shown of it goes.
    partial = "msg_fx_partial"
    stream({"type": "message_start", "message": {"id": partial, "type": "message", "role": "assistant",
                                                 "model": log.model, "content": []}})
    stream({"type": "content_block_start", "index": 0, "content_block": {"type": "text", "text": ""}})
    stream({"type": "content_block_delta", "index": 0, "delta": {"type": "text_delta", "text": "Moving the fir"}})
    log.c({"type": "tombstone", "session_id": new,
           "message": {"type": "assistant", "uuid": log._id("d0000000"),
                       "message": {"id": partial, "type": "message", "role": "assistant", "model": log.model,
                                   "content": [{"type": "text", "text": "Moving the fir"}]}}})
    log.say("Moving the first table.", **here)
    log.c({"type": "os_notification", "message": "The migration finished: 12 tables moved.",
           "notification_type": "push", "session_id": new}, 4000)
    log.say("All 12 tables are moved; one warning is left.", **here)
    log.result(**here)
    # /goal: a hook looks each time Claude would stop, and sends it on until the goal is met.
    goal = {"condition": "the migration runs clean", "iterations": 0, "set_at": BASE, "tokens_at_start": 25260}
    log.ask("/goal the migration runs clean")
    log.c({"type": "active_goal", "value": goal, "session_id": new})
    log.say("Running it again.", **here)
    log.c({"type": "active_goal", "session_id": new,
           "value": dict(goal, iterations=1, last_reason="the run still prints a warning")})
    log.say("The warning came from a stale index; it is rebuilt.", **here)
    log.c({"type": "active_goal", "value": None, "session_id": new})
    log.result(**here)
    # A question on the side while the API is busy.
    log.system("control_request_progress", request_id="mc-1-9", status="started", **here)
    log.system("control_request_progress", request_id="mc-1-9", status="api_retry", attempt=1, max_retries=10,
               retry_delay_ms=2000, error_status=529, **here)
    log.write("signals.jsonl")


def usage():
    """An answer to get_usage as a claude.ai plan gets it: the session part is this machine's
    real answer, rate_limits is built from the schema (control.get_usage, v4 in the binary).
    resets_at is told from recorded_at, so the sheet can show it as of now."""
    day = 86400

    def iso(seconds):
        t = BASE // 1000 + seconds
        return __import__("datetime").datetime.fromtimestamp(t, __import__("datetime").timezone.utc).strftime("%Y-%m-%dT%H:%M:%S.000Z")

    data = {
        "recorded_at": iso(0),
        "session": {
            "total_cost_usd": 0.5786986499999999, "total_api_duration_ms": 223518, "total_duration_ms": 1675019,
            "total_lines_added": 13, "total_lines_removed": 0,
            "model_usage": {
                "claude-haiku-4-5@20251001": {
                    "inputTokens": 19139, "outputTokens": 15790, "cacheReadInputTokens": 2238994,
                    "cacheCreationInputTokens": 76615, "webSearchRequests": 1, "costUSD": 0.4277571499999999,
                    "contextWindow": 200000, "maxOutputTokens": 32000, "thinkingTokens": 10710,
                    "canonicalModel": "claude-haiku-4-5", "provider": "firstParty", "costBasis": "list"},
                "claude-sonnet-5-5": {
                    "inputTokens": 6, "outputTokens": 503, "cacheReadInputTokens": 106145,
                    "cacheCreationInputTokens": 54114, "webSearchRequests": 0, "costUSD": 0.15094149999999998,
                    "contextWindow": 1000000, "maxOutputTokens": 128000, "thinkingTokens": 110,
                    "canonicalModel": "claude-sonnet-5-5", "provider": "firstParty", "costBasis": "list"}}},
        "subscription_type": "max",
        "rate_limits_available": True,
        "rate_limits": {
            "five_hour": {"utilization": 87, "resets_at": iso(2 * 3600 + 600)},
            "seven_day": {"utilization": 41.5, "resets_at": iso(4 * day + 3 * 3600)},
            "seven_day_oauth_apps": None,
            "seven_day_opus": {"utilization": 96, "resets_at": iso(4 * day + 3 * 3600)},
            "seven_day_sonnet": {"utilization": 12, "resets_at": iso(4 * day + 3 * 3600)},
            "model_scoped": [{"display_name": "Fable", "utilization": 73, "resets_at": iso(2 * day)},
                             {"display_name": "Haiku", "utilization": None, "resets_at": None}],
            "extra_usage": {"is_enabled": True, "monthly_limit": 5000, "used_credits": 1240, "utilization": 24.8,
                            "currency": "USD"}},
        "behaviors": None,
    }
    path = os.path.join(ROOT, "usage-limits.json")
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, indent=1)
        f.write("\n")
    print(os.path.relpath(path))


plugin_ui()
auth()
logged_out()
limits()
signals()
usage()
