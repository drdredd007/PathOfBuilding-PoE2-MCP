# Расчёты PoB в веб-версии ChatGPT

**Для старта лиги с другого компьютера:** откройте [план Дуэлянта](../../docs/league-start-1.0-duelist.ru.md). Для расчёта скачайте [готовый пакет Linux x86-64](https://github.com/drdredd007/PathOfBuilding-PoE2-MCP/raw/refs/heads/dev/mcp/web/downloads/pob2-agent-linux-x64.zip) и приложите его к чату вместе с экспортом PoB. [Команды для агента](portable.ru.md).

## Как выбрать способ

| Где работает агент | Как вызвать движок |
| --- | --- |
| Веб-чат с загрузкой файлов и исполнением нативных Linux-процессов | Приложить ZIP и XML. Агент извлекает архив, выполняет `python3 pob.py --info` и `python3 pob.py --xml build.xml`. После загрузки интернет, сервер и домашний ПК для вычислений не нужны. Возможности среды конкретного чата проверяются командой `--example fireball`. |
| Codex web или другой Linux-агент с checkout форка | Открыть основную ветку `dev`, выполнить команды следующего раздела. Зависимостей из интернета для CLI нет. |
| ChatGPT с подключёнными пользовательскими MCP-серверами | Запустить калькулятор и Secure MCP Tunnel на постоянно доступном хосте. После первичной привязки агент вызывает инструменты в чате без повторной загрузки движка. |

[Анализ файлов в ChatGPT](https://help.openai.com/en/articles/8437071-data-analysis-with-chatgpt) · [Доступность пользовательских MCP-серверов](https://help.openai.com/en/articles/12584461-connecting-custom-mcp-servers-in-chatgpt)

## Команды из чистого Linux checkout

Из корня репозитория в Linux x86-64 с Python 3.9+:

```sh
export POB_WEB_BUNDLE="$(mktemp -d)"
python3 -m zipfile -e mcp/web/downloads/pob2-agent-linux-x64.zip "$POB_WEB_BUNDLE"
python3 "$POB_WEB_BUNDLE/pob.py" --info
python3 "$POB_WEB_BUNDLE/pob.py" --example fireball
```

Для нового экспорта передайте `--xml /path/to/build.xml` или `--code-file /path/to/export.txt`. Флаг `--all` включает группы, слоты и полные скалярные результаты PoB. Для изменения дерева или предметов сделайте копию XML, внесите изменения и рассчитайте обе версии. Проверяйте список `warnings`, фактическое выбранное умение, версию дерева, босса и условия баффов.

## Приватный MCP для ChatGPT

На постоянно доступном Linux x86-64 хосте распакуйте архив в постоянный каталог, например `/opt/pob-agent`. Установите checkout ветки `dev`, Node.js 20+ и Python 3.9+. Из корня checkout:

```sh
export POB_WEB_BUNDLE=/opt/pob-agent
npm --prefix mcp ci --omit=dev
node mcp/web/test.cjs
```

По умолчанию `node mcp/web/server.cjs` запускает MCP по stdio. Также доступен Streamable HTTP на loopback для HTTP-клиента или локального прокси: `node mcp/web/server.cjs --http`, путь `http://127.0.0.1:8787/mcp`. Порт меняется через `PORT`. Для проверки HTTP выполнить `node mcp/web/test.cjs --http`. Прямое подключение из ChatGPT по URL требует публичного HTTPS. Для приватного хоста используйте туннель ниже.

1. Создайте Secure MCP Tunnel в настройках OpenAI Platform и привяжите его к нужному workspace ChatGPT. На хосте установите официальный `tunnel-client` и задайте учётные данные туннеля через окружение согласно инструкции OpenAI. При запуске как сервиса передайте ему также `POB_WEB_BUNDLE` и путь к Node/Python. В примере checkout находится в `/opt/pob-fork`.
2. Создайте и проверьте профиль:

   ```sh
   tunnel-client init --sample sample_mcp_stdio_local --profile pob2 --tunnel-id "$TUNNEL_ID" --mcp-command "node /opt/pob-fork/mcp/web/server.cjs"
   tunnel-client doctor --profile pob2 --explain
   tunnel-client run --profile pob2
   ```

3. В ChatGPT Web откройте **Plugins → + → Add custom MCP server → Tunnel**, выберите привязанный туннель и установите подключение. Доступ зависит от тарифа и прав workspace. В новом чате выберите плагин через `@`. Для Workspace Agent включите его инструменты в настройках этого агента.
4. Попросите: «Вызови engine_info, прочитай starter_plan и рассчитай пример fireball. Затем замени Controlled Destruction в группе 1, слоте 2 на Considered Casting и сравни CombinedDPS». При подключении по туннелю для больших XML используйте сжатый экспорт: лимит всего сообщения туннеля — 10 МиБ.

[Инструкция OpenAI по Secure MCP Tunnel](https://developers.openai.com/api/docs/guides/secure-mcp-tunnels) · [Подключение и проверка в ChatGPT](https://developers.openai.com/plugins/deploy/connect-chatgpt)

## Инструменты и версия

- `engine_info` возвращает версию установленного движка и доступные деревья.
- `starter_plan` отдаёт текст плана по актам и перехода на мечи.
- `analyze_build` принимает ровно один из `xml`, `code`, `example: "fireball"`. Поддерживает `detail: "all"` и временные замены поддержек через `edits`. Каждый расчёт запускает оригинальный Lua-код PoB в отдельном процессе. Вход — содержимое экспорта. Сервер не сохраняет присланные билды.

Для работы именно с открытым, в том числе несохранённым Windows-билдом, установите [локальный мост](../README.md) и подключите через отдельный приватный туннель команду `node F:\POB\MCP\server.cjs` на том Windows-хосте. Этот профиль имеет доступ к локальным данным и может менять камни в открытом PoB. Выдавайте его своему приватному workspace отдельно от калькулятора. Для автономного калькулятора на Windows задайте `POB_MCP_RUNTIME=F:\POB` с установленным BatchHost и запустите `node mcp/web/server.cjs` из checkout. При необходимости укажите исполняемый Python через `POB_PYTHON`.

## Обновление пакета

Для обновления движка укажите в `mcp/engine-revision` коммит совместимого релиза PoB с MCP-обвязкой. В неглубоком клоне предварительно выполните `git fetch --depth=1 origin "$(cat mcp/engine-revision)"`. Из полного checkout с Docker и Python выполните `python3 mcp/web/build_bundle.py mcp/web/downloads/pob2-agent-linux-x64.zip`. Сборщик берёт движок и данные из закреплённого коммита, MCP и план из текущей ветки, нативные файлы — из закреплённого upstream CI-образа. Workflow **PoB web calculator** пересобирает пакет и проверяет расчёты и оба транспорта на Linux. После обновления замените архив на хосте и проверьте версии через `engine_info`.
