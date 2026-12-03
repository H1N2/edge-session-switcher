#!/bin/bash
# .claude/hooks/production-guard.sh
# 拦截包含 production 和 deploy 字样的命令，要求人工二次确认。
# 仅作为示例：建议只在踩坑代价很高的 1-2 个场景启用，不要一开始就铺开一整套 Hook。
#
# 依赖说明：本脚本依赖 bash + jq。Windows 环境默认没有 jq（Git Bash 也不自带），
# 部署前先执行 `jq --version` 确认可用；没有 jq 时改用下方的 grep 备用实现，或先安装 jq。
#
# 局限说明：按 "production" AND "deploy" 字面匹配只是象征性防线（写成 prod 即可绕过）。
# 真正的防线是"生产操作必须由人执行"这条团队约定，脚本只负责挡住无心之失。

cmd=$(jq -r '.tool_input.command' < /dev/stdin)
# 无 jq 环境的备用实现（粗匹配，足够用于拦截）：
# cmd=$(grep -o '"command"[^,]*' | head -1)
if [[ "$cmd" == *"production"* && "$cmd" == *"deploy"* ]]; then
  echo "该命令涉及生产环境部署，请由团队负责人手动执行，Claude 不能自动运行。" >&2
  exit 2
fi
exit 0
