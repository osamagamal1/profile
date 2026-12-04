# Penetration Tester Portfolio & Writeups

A dark-obsidian & electric-violet cybersecurity portfolio built for showcasing your penetration testing profile, certifications, offensive security capabilities, and technical vulnerability writeups.

## Project Structure

- `index.html` — Main portfolio layout, Markdown writeup reader modal, and in-browser Portfolio Studio
- `styles.css` — Dark cyberpunk purple grid theme, glassmorphic cards, and responsive layout
- `app.js` — Interactive filtering, search, XSS-safe Markdown renderer, code copy buttons, and Studio exporter
- `data/portfolio-data.js` — All your profile info, stats, skills, certifications, social links, and writeups
- `assets/hero-avatar.jpg` — Custom cybernetic purple hero visual

## How to Customize Your Info & Writeups

### Option 1: Edit `data/portfolio-data.js` Directly
Open `data/portfolio-data.js` and update:
- `profile` (`handle`, `fullName`, `bio`, `email`, `location`, `pgpFingerprint`, `socials`)
- `stats` (4-column hero metrics)
- `about.highlights`, `certifications`, `arsenal`, `methodology`
- `writeups` (add Markdown writeups with severity, CVSS, target, category, and tags)

### Option 2: Use the Built-in Portfolio Studio
1. Open `index.html` in a browser (or run a local server).
2. Click the **Edit (pencil)** icon in the navbar or **+ New Writeup** in the Writeups section.
3. Update your info or write a new Markdown writeup and preview it live.
4. Go to **Save / Export** and click **Download data/portfolio-data.js**, then replace `data/portfolio-data.js` in your project folder so your changes are permanent for deployment (e.g., GitHub Pages, Netlify, Cloudflare Pages).

## Running Locally

Because this is a zero-build static site, you can open `index.html` directly or serve it locally:

```bash
python -m http.server 8080
```
