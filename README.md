# AI-Native Technical Writing & DevDocs Samples

Welcome to my central repository for developer documentation samples, API references, and technical writing projects. This repository serves as a living portfolio of my work as I specialize in bridging the gap between complex software systems and clear, actionable developer documentation.

---

## 🛠️ The Workspace: AI-Native Workflow

This repository is built and maintained using an **AI-native development workflow**, leveraging cutting-edge LLMs to optimize documentation accuracy, code validation, and structure.

* **IDE Integration:** Powered by **GitHub Copilot** in VS Code for real-time code snippet generation, markdown formatting assistance, and structural consistency.
* **Terminal Integration:** Powered by **Gemini** at the command line for rapid scripting, linting, automation tasks, and quick conceptual checks.

This hybrid approach ensures that the documentation is not only precise but also follows modern, agile development practices.



## 🚀 Key Focus Areas

* **API Documentation:** Transforming complex REST APIs into highly readable Postman collections and OpenAPI specifications.
* **Docs-as-Code:** Managing documentation using the same tools as code (Git, GitHub, Markdown, automated linters).
* **Developer Experience (DX):** Creating clear quick-start guides and error-handling documentation that reduce developer friction.

---

## 🔍 Site search

The documentation site uses [Pagefind](https://pagefind.app/) for search. Pagefind indexes the built HTML after the Jekyll build, so every new page becomes searchable without extra configuration. The deploy workflow runs `npm run search:index` after `jekyll build`.

To preview the site with search on your computer, run:

```bash
npm install
npm run preview
```

Then open `http://localhost:1414`. A plain `jekyll serve` does not build the search index, so the search box stays hidden there.

---

## 📈 Continuous Improvement

I follow a disciplined daily routine to keep this repository sharp and relevant:
1.  **Grammar & Mechanics:** Continuous refinement of tone, clarity, and style.
2.  **Sample Updates:** Regular pushes to ensure all samples are up to date.
3.  **Open Source Contributions:** Applying these documentation standards to wider community projects wherever possible.

---

## 📬 Contact & Connect

If you are looking for a technical writer who speaks fluent developer, let's connect!

* **Email:** maragonivenkatsai@gmail.com 

# How to run this repository

Run the following commands:

```sh
bundle install
npm install
npm run convert
bundle exec jekyll serve --source docs
```

Open http://127.0.0.1:4000 in a web browser.

The following screen is displayed:
![local repo](image.png)

  
