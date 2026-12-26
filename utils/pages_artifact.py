"""确认 Pages 将按名称读取到刚上传的那一份网页包。"""

import json
import os
import subprocess
import time


def main():
    repo = os.environ["GITHUB_REPOSITORY"]
    run_id = int(os.environ["GITHUB_RUN_ID"])
    upload_id = int(os.environ["PAGES_ARTIFACT_ID"])
    path = f"repos/{repo}/actions/runs/{run_id}/artifacts?name=github-pages"

    # 上传回执可能先于列表更新。只重试只读查询，不重复上传或发起部署。
    for delay in (0, 2, 5, 10):
        if delay:
            time.sleep(delay)
        try:
            result = json.loads(subprocess.check_output(["gh", "api", path], timeout=15))
        except (subprocess.CalledProcessError, subprocess.TimeoutExpired):
            continue
        files = result["artifacts"]
        if not files:
            continue
        item = files[0]
        if (
            result["total_count"] != 1
            or len(files) != 1
            or item["id"] != upload_id
            or item["name"] != "github-pages"
            or item["workflow_run"]["id"] != run_id
            or item["expired"] is not False
            or item["size_in_bytes"] <= 0
        ):
            raise SystemExit(f"Pages 文件与本次上传不匹配，停止发布。运行 {run_id}，上传 {upload_id}")
        print(f"Pages 已确认运行 {run_id} 的上传文件 {upload_id}")
        return
    raise SystemExit(f"未找到可用的 Pages 上传记录，停止发布。运行 {run_id}，上传 {upload_id}")


if __name__ == "__main__":
    main()
