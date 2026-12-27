"""确认 Pages 将按名称读取到刚上传的那一份网页包。"""

import json
import os
import subprocess
import time


def pending_fields(result, run_id, upload_id):
    files = result["artifacts"]
    if not files:
        return ["artifacts"]
    item = files[0]
    indexed_run = (item.get("workflow_run") or {}).get("id")
    if (
        len(files) != 1
        or result["total_count"] > 1
        or item["id"] != upload_id
        or item["name"] != "github-pages"
        or indexed_run not in (None, run_id)
        or item["expired"] is not False
    ):
        raise SystemExit(f"Pages 文件与本次上传不匹配，停止发布。运行 {run_id}，上传 {upload_id}")
    missing = []
    if result["total_count"] != 1:
        missing.append("total_count")
    if indexed_run is None:
        missing.append("workflow_run")
    if (item.get("size_in_bytes") or 0) <= 0:
        missing.append("size_in_bytes")
    return missing


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    run_id = int(os.environ["GITHUB_RUN_ID"])
    upload_id = int(os.environ["PAGES_ARTIFACT_ID"])
    path = f"repos/{repo}/actions/runs/{run_id}/artifacts?name=github-pages"

    # 上传回执、文件列表和大小可能分开到达。只复查缺失信息，不重传或重复部署。
    for delay in (0, 2, 5, 10):
        if delay:
            time.sleep(delay)
        try:
            result = json.loads(subprocess.check_output(["gh", "api", path], timeout=15))
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            missing = ["API"]
        else:
            missing = pending_fields(result, run_id, upload_id)
        if not missing:
            print(f"Pages 已确认运行 {run_id} 的上传文件 {upload_id}")
            return
        print(f"Pages 上传记录尚未就绪，待核对 {', '.join(missing)}", flush=True)
    raise SystemExit(f"未找到可用的 Pages 上传记录，停止发布。运行 {run_id}，上传 {upload_id}，缺少 {', '.join(missing)}")


if __name__ == "__main__":
    main()
