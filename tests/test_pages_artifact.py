import json
import subprocess
from pathlib import Path

import pytest


def test_pages_deploy_waits_for_the_uploaded_build():
    workflow = (Path(__file__).parents[1] / ".github/workflows/site.yml").read_text()
    build, separator, publish = workflow.partition("\n  deploy:\n")
    assert separator and "needs: site" in publish
    assert "steps.upload.outputs.artifact_id" in build
    assert "python -m utils.pages_artifact" in build
    assert "actions/deploy-pages@" not in build
    assert publish.count("actions/deploy-pages@") == 1
    assert "name: github-pages" in publish


def run_check(monkeypatch, responses):
    from utils import pages_artifact

    monkeypatch.setenv("GITHUB_REPOSITORY", "owner/repo")
    monkeypatch.setenv("GITHUB_RUN_ID", "42")
    monkeypatch.setenv("PAGES_ARTIFACT_ID", "73")
    requests = []

    def fetch(command, **kwargs):
        assert command == ["gh", "api", "repos/owner/repo/actions/runs/42/artifacts?name=github-pages"]
        requests.append(command)
        response = next(responses)
        if isinstance(response, Exception):
            raise response
        if isinstance(response, dict):
            return json.dumps(response)
        return json.dumps({"total_count": len(response), "artifacts": response})

    monkeypatch.setattr(subprocess, "check_output", fetch)
    monkeypatch.setattr(pages_artifact.time, "sleep", lambda _: None)
    pages_artifact.main()
    return len(requests)


def artifact(**changes):
    return dict({"id": 73, "name": "github-pages", "size_in_bytes": 1024, "expired": False,
                 "workflow_run": {"id": 42}}, **changes)


def test_visibility_lag_only_retries_the_read(monkeypatch):
    error = subprocess.CalledProcessError(1, "gh")
    assert run_check(monkeypatch, iter([error, [artifact()]])) == 2
    assert run_check(monkeypatch, iter([[artifact()]])) == 1


@pytest.mark.parametrize("pending, field", [
    ([], "artifacts"),
    (subprocess.TimeoutExpired("gh", 15), "API"),
    ([artifact(size_in_bytes=0)], "size_in_bytes"),
    ([artifact(workflow_run=None)], "workflow_run"),
    ({"total_count": 0, "artifacts": [artifact()]}, "total_count"),
])
def test_partially_indexed_upload_must_be_rechecked(monkeypatch, capsys, pending, field):
    assert run_check(monkeypatch, iter([pending, [artifact()]])) == 2
    assert field in capsys.readouterr().out
    responses = iter([pending] * 4)
    with pytest.raises(SystemExit, match="未找到") as stopped:
        run_check(monkeypatch, responses)
    assert not list(responses)
    assert field in str(stopped.value)


@pytest.mark.parametrize("files", [
    [artifact(id=99)], [artifact(expired=True)],
    [artifact(name="unrelated")], [artifact(workflow_run={"id": 17})],
    [artifact(), artifact(id=99)],
    [artifact(workflow_run={"id": 0})],
    {"total_count": 2, "artifacts": [artifact()]},
    {"total_count": 1, "artifacts": [artifact(), artifact(id=99)]},
])
def test_unusable_or_ambiguous_build_never_deploys(monkeypatch, files):
    with pytest.raises(SystemExit, match="不匹配"):
        run_check(monkeypatch, iter([files]))


def test_upload_ready_on_last_read_succeeds(monkeypatch):
    assert run_check(monkeypatch, iter([[], [], [], [artifact()]])) == 4
