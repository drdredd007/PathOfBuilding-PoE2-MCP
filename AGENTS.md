# Расчёты игровых билдов

Готовый калькулятор этого форка и инструкция для агента находятся в ветке [mcp-v0.23.1](https://github.com/drdredd007/PathOfBuilding-PoE2-MCP/blob/mcp-v0.23.1/AGENTS.md). Выберите её при создании среды Codex Web. Для уже открытой Linux-среды с доступом к GitHub можно получить пакет отдельно, сохраняя текущий checkout:

```sh
POB_DIR="$(mktemp -d)"
curl --fail --location --silent --show-error https://raw.githubusercontent.com/drdredd007/PathOfBuilding-PoE2-MCP/61c9427f8d4d1f84515ad6d91e702a5f6148dbf4/mcp/web/downloads/pob2-agent-linux-x64.zip --output "$POB_DIR/pob.zip"
echo "aaeef75787aee1dc79a2a07e8dc72458097c826a33c3375d15f988291699a3e8  $POB_DIR/pob.zip" | sha256sum --check &&
  python3 -m zipfile -e "$POB_DIR/pob.zip" "$POB_DIR" &&
  python3 "$POB_DIR/pob.py" --info
```

Для контрольного расчёта выполните `python3 "$POB_DIR/pob.py" --example fireball`. Для пользовательского экспорта передайте `--xml /path/to/build.xml` или `--code-file /path/to/export.txt`. Сверяйте версию движка, выбранное умение и предупреждения. [План старта Дуэлянта и перехода на мечи](https://github.com/drdredd007/PathOfBuilding-PoE2-MCP/blob/mcp-v0.23.1/docs/league-start-1.0-duelist.ru.md).
