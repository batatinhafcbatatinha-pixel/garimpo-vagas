# Garimpo

[Português (Brasil)](../README.md) | **English**

A local indexer of junior dev jobs and public IT civil service exams. It shows everything on a website with filters, in two tabs:

- **Vagas (Jobs):** Gupy, LinkedIn, InfoJobs, Glassdoor, Indeed, Sólides, Catho, Empregos.com.br, Vagas.com, BNE, GeekHunter, Programathor, Remotar, Trampos, 99jobs, APInfo and PUCRS Carreiras
- **Concursos (Exams):** PCI Concursos, Porto Alegre City Hall, CIEE-RS and national CIEE (public exams, selection processes and internships at public agencies)

> There is also a published version, updated automatically once a day: https://batatinhafcbatatinha-pixel.github.io/garimpo-vagas/ (code in the `site` branch, see [Published version](#published-version)).

## How to use

Requires [Node.js](https://nodejs.org) 20 or newer. There are no dependencies to install.

```
node server.js
```

Open http://localhost:4321 and click **Atualizar vagas** (Update jobs), which takes about 2 minutes. On Windows, you can open it by double-clicking `Abrir Garimpo.bat`.

### Automatic update

Next to the button, **Auto** chooses how often the site updates itself: Off, 1 h, 3 h, 6 h, 12 h or 24 h. It counts from the last update and uses the selected sources, just like the button. The choice is saved in the browser, and the automatic update only runs while the site is open in some tab.

Next to it, **F5 refaz a coleta** (F5 redoes the scrape): when on, reloading the page (F5) triggers a full update, on all sources. Opening the site for the first time triggers nothing, and if an update is already running, the site just follows it. When off, F5 only reloads the page. This choice is also saved in the browser.

Jobs appear while the update runs: each source that finishes is added to the list right away, and sources that are still searching keep the jobs from the previous update. At the end, the list is the same as when everything finishes.

## Filters

- Location: Porto Alegre, remote Brazil, Greater POA, others
- Level: junior, trainee, internship, mid-level, senior
- Without requiring a college degree
- Must mention high school or technical education
- Must state the salary, with a minimum value
- Area: development, IT/support (networks, infrastructure, security, BI) or AI/data (all checked by default)
- Site, publication date, only new jobs, only IT and AI jobs
- Hide jobs in English, PCD-only or women-only (all three come on by default)
- Hide talent pool (off by default): sign-ups for future jobs, marked with the "Banco de talentos" tag

The search ignores accents, treats "junior", "júnior" and "jr" as the same thing, and searching for júnior does not bring mid-level or senior jobs.

## Exam filters

- Region: Porto Alegre, rest of RS, other states
- Type: public exam, selection process, internship, apprentice
- IT area only
- Accepts high school or technical education
- Must state salary or stipend

On every update, jobs that left the sites and exams with closed registration disappear from the list.

## Applications and hidden jobs

Each card has two buttons:

- **Já me candidatei** (or **Já me inscrevi**), I already applied: the job leaves the lists and goes to the **Candidaturas** tab.
- **Esconder** (Hide): removes a job you are not interested in from the list. It stays in the **Escondidas** tab, from where it comes back with **Mostrar de novo** (Show again).

Both lists are saved on the server (`data/candidaturas.json` and `data/escondidas.json`), so they apply on the computer, the phone and the TV. The `data/` folder is in `.gitignore` and never goes to the repository or the published site.

The site also opens on a phone and on a TV over the local network; the address appears in the footer.

## Published version

The `site` branch has a read-only version of Garimpo, published on GitHub Pages at https://batatinhafcbatatinha-pixel.github.io/garimpo-vagas/. It has no server, no update button and no **Auto**; the applications and hidden jobs there are kept in each device's browser.

The `.github/workflows/pages.yml` workflow lives here on `main` because GitHub only triggers schedules from the default branch. It runs every day at 12:00 UTC (9 am in Brasília), or manually at **Actions → Atualizar e publicar → Run workflow**, checks out the `site` branch, fetches the jobs and publishes. Details in the README of the `site` branch.

## Limits

- On PCI Concursos, education level and salary apply to the whole exam, not just the IT position.
- PUCRS Carreiras posts jobs from every field (law, sales, engineering...), almost all internships. They all come in a single request and the IT filter picks the tech ones. The company name is removed from the job title so it doesn't fool that filter ("Lydia Sistemas" doesn't make a customer service job an IT job).

- Indeed refuses ordinary HTTP clients, so it is fetched through Edge (or Chrome) in headless mode, without opening a window. Each search takes about 7 s. Without an installed browser, or if Indeed blocks anyway, the site offers links to open the search directly there.
- Glassdoor refuses automated browsers and the Node HTTP client, so it is fetched with `curl` (included in Windows 10+). It reads up to 5 pages per search and the full description through the internal APIs the site itself uses; up to 500 new descriptions per update, the rest come in the next one. When Glassdoor shows the anti-bot check, the source appears as blocked, keeps the jobs from the previous update, and the site offers links to open the search directly there.
- APInfo has a short query quota: when it runs out midway, the source keeps what it has already read and the jobs from the latest updates (up to 30 days). Jobs from there open on the search page, because each job's link requires a session.
- Catho, Vagas.com, BNE, GeekHunter, Programathor, Trampos and 99jobs open the page of each new job to read the full description, with a limit per update; the rest come in the next one. Until then the job appears with the search summary.
- On BNE the title is just the role ("Desenvolvedor", "Programador"), so the level is almost always left as not informed.
- On Catho the work model is not in the data; it is inferred from the description.
- Jobs from a "confidential company" are not merged with others of the same title, because there is no way to know whether they are the same job.
- Dropped: Revelo (requires login), Mindsight (only has each company's careers page, no general search), Código Fonte (the jobs section is gone), TechRecruit and RocketJobs (no job site with that name is online).
- Level, education and salary are inferred from the job text and may be wrong.
- The searches (terms and city) are at the top of each file in `sources/`.

## Tests

```
node --test
```
