<div align="center">
  <img src="client/public/icon-256.png" alt="Koma PDF Logo" width="84" height="84" />
  <h1>Koma PDF (Manga Archiver)</h1>
  <p>Full-stack вебзастосунок для парсингу манги, керування локальною бібліотекою та збірки томів у PDF.</p>
  <p>
    <img src="https://img.shields.io/badge/TypeScript-Strict-3178C6?style=flat-square&logo=typescript&logoColor=white" alt="TypeScript" />
    <img src="https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black" alt="React 19" />
    <img src="https://img.shields.io/badge/Redux_Toolkit-2.x-764ABC?style=flat-square&logo=redux&logoColor=white" alt="Redux Toolkit" />
    <img src="https://img.shields.io/badge/Express-5-000000?style=flat-square&logo=express&logoColor=white" alt="Express 5" />
    <img src="https://img.shields.io/badge/SQLite-WAL-003B57?style=flat-square&logo=sqlite&logoColor=white" alt="SQLite" />
    <img src="https://img.shields.io/badge/Playwright-Chromium-2EAD33?style=flat-square&logo=playwright&logoColor=white" alt="Playwright" />
  </p>
</div>

---

## Про проєкт

**Koma PDF** автоматизує повний цикл архівування манги: від парсингу каталогу й збереження сесій до багатопотокового завантаження сторінок, конвертації форматів зображень та формування готових PDF у структурованій папці на диску.

## Інтерфейс

<table>
  <tr>
    <td align="center" width="50%">
      <img src="client/src/assets/1.png" alt="Каталог і групи тайтлів" /><br />
      <sub><b>Каталог, групи тайтлів та додавання за URL</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="client/src/assets/2.png" alt="Вибір томів і глав для PDF" /><br />
      <sub><b>Вибір томів/глав, діапазони та Shift + клік</b></sub>
    </td>
  </tr>
  <tr>
    <td align="center" width="50%">
      <img src="client/src/assets/3.png" alt="Міні-статистика архіву" /><br />
      <sub><b>Статистика архіву та розподіл оцінок</b></sub>
    </td>
    <td align="center" width="50%">
      <img src="client/src/assets/4.png" alt="Налаштування та теми оформлення" /><br />
      <sub><b>Налаштування тем і папки бібліотеки</b></sub>
    </td>
  </tr>
</table>

## Архітектура та технічні рішення

```mermaid
flowchart LR
    UI["React 19 + Redux Toolkit"] -->|REST + SSE| API["Express 5 (TypeScript)"]
    API --> DB[("SQLite (WAL Mode)")]
    API --> Parser["Playwright Scraper"]
    Parser --> Pipeline["Image Pool + Sharp + pdf-lib"]
    Pipeline --> Disk["Папка бібліотеки (<Група>/<Тайтл>/*.pdf)"]
```

- **Потоковий прогрес та скасування (SSE + `AbortController`):** генерація PDF виконується у фоновій задачі з передачею етапів через Server-Sent Events (`/api/manga/download-jobs/:jobId/events`) і миттєвим перериванням запитів Playwright та `fetch` за кнопкою «Скасувати».
- **Відмовостійкий Playwright-парсер:** серіалізований доступ до persistent-профілю (`server/data/browser-profile`) для роботи з 18+ тайтлами, перехоплення API-відповідей із DOM fallback, обробка `429` (`Retry-After`) з exponential backoff та паузами між главами.
- **Пайплайн зображень і PDF:** конкурентне завантаження сторінок (пул із 4 воркерів), визначення формату за magic bytes, транскодування `WebP`/`AVIF` у JPEG через `sharp` і збірка документів через `pdf-lib`.
- **Локальне сховище SQLite (WAL mode):** реляційна схема (`manga_groups`, `mangas`, `chapters`, `chapter_pages`, `app_settings`), транзакційні оновлення, кешування URL сторінок і відстеження вже конвертованих глав.
- **Файлова структура та Windows-лаунчер:** пряме збереження у `<Папка бібліотеки>/<Назва групи>/<Назва тайтлу>/<Файл>.pdf`, відкриття файлу в Explorer (`/select,`) та безконсольний запуск в окремому `--app` вікні (`start-manga-archiver.vbs` + `launch.mjs`).

## Основний функціонал

- Парсинг тайтлів за URL, перевірка нових томів і глав при запуску застосунку.
- Вибір матеріалів за томами або главами: «Обрати всі нескачані», діапазон `з ... по ...`, `Shift + клік`.
- Групування частин однієї історії в групи, система оцінок (`1–10`) для завершених тайтлів і груп.
- Вкладка статистики (конвертовані глави/томи, розмір бібліотеки на диску, розподіл оцінок) та налаштувань (папка збереження, кеш, вхід в акаунт, 3 теми: `midnight-indigo`, `tokyo-night`, `dark-gold`).

## Стек технологій

- **Frontend:** React 19, TypeScript, Redux Toolkit, React Router, SCSS Modules, Vite, ESLint
- **Backend:** Node.js, Express 5, TypeScript (`strict`), `better-sqlite3`, Playwright, `pdf-lib`, `sharp`, Cheerio

## Швидкий старт

**Вимоги:** Node.js 20+, npm, Google Chrome або Microsoft Edge (для віконного режиму на Windows).

```bash
# 1. Клонування та встановлення залежностей
git clone https://github.com/Benj1r00/koma-pdf.git
cd koma-pdf
npm --prefix server install
npm --prefix client install

# 2. Встановлення Chromium для Playwright
npx --prefix server playwright install chromium
```

За потреби скопіюйте `server/.env.example` у `server/.env` (`PORT=3000`).

### Запуск у режимі розробки

```bash
npm --prefix server run dev
npm --prefix client run dev
```

### Вхід для 18+ тайтлів (опціонально)

Відкрийте браузер авторизації з вкладки **Налаштування** в інтерфейсі або командою:

```bash
npm --prefix server run login
```

### Продакшн-збірка та віконний режим

```bash
npm --prefix server run build
npm --prefix client run build
node launch.mjs
```

На Windows для безконсольного запуску використовуйте `start-manga-archiver.vbs`, а для зупинки фонового сервера — `stop-server.cmd`.
