# www.fenildoshi.com

Source for Fenil R. Doshi's academic homepage, served by GitHub Pages from the `master` branch.

It is a single static page with no build step. The layout is adapted from [Jon Barron's website](https://github.com/jonbarron/jonbarron.github.io).

## Layout

| Path | What it is |
|---|---|
| `index.html` | The homepage |
| `stylesheet.css` | All styles, including the light and dark themes |
| `background.js` | Animated margin background and the light/dark toggle |
| `research.js` | The Research section's three directions, which branch out of the summary on hover (desktop only; phones and tablets show just the summary) |
| `404.html` | "Page not found" page. Also redirects old URLs: `/research`, `/publications`, `/about`, `/cv`, and anything under the old `/files/` or `/images/` folders → `/assets/…` |
| `assets/images/` | Profile photo, logos and paper thumbnails |
| `assets/files/` | CV, posters, paper PDFs and standalone explainer pages (`extra/`). These URLs get shared, so avoid renaming them |
| `CNAME` | Custom domain (`www.fenildoshi.com`). Don't delete |
| `.nojekyll` | Tells GitHub Pages to serve the files as they are, without running Jekyll |

Project pages such as `/bfd-transformers/`, `/configural-shape/` and `/factor_flow_viz/` live in their own repositories. Don't create folders with those names here.

## Preview locally

```bash
python3 -m http.server 8000
# then open http://localhost:8000
```

The previous Jekyll (academicpages) version of the site is preserved on the `old-jekyll-site` branch.
