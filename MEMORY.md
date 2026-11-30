# MySklad — память проекта

## Деплой и сервер
- **Сервер**: VM `docker` (`192.168.20.5`), каталог `/opt/docker/mysklad`.
- **Порт**: `3001:3000` (порт `3000` занят `adguardhome`), переопределяется через `/opt/docker/mysklad/docker-compose.override.yml`.
- **Данные**: `/opt/docker/mysklad/data` (владелец UID/GID `1000:1000`, так как в контейнере `USER node`).
- **Автодеплой**: GitHub Actions self-hosted runner (`actions.runner.Coolfer-mysklad.docker.service` от пользователя `runner`), триггер — пуш в ветку `main` ([deploy.yml](.github/workflows/deploy.yml)).

## Локальный запуск (Windows)
- Порт `3000` на Windows заблокирован для биндинга, локальный [docker-compose.override.yml](docker-compose.override.yml) (в `.gitignore`) пробрасывает `3001:3000`.
- Бэкап старой БД v1/v2 сохранён в `data/mysklad.v1.bak.db`.
