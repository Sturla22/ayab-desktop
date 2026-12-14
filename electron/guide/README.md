# Editing the guide

The English guide in [ui/user-guide.html](../ui/user-guide.html) supplies the page layout and the US English text. The build applies UK spelling changes to that page. Each other locale in the Qt translation table has a UTF-8 text file here. The app opens the matching local HTML file when you press F1.

In each translation, the first section contains the title, large text button, print button, topics button, search label, navigation label, empty search message, swatch description and four topic group names. Use plain text for those lines.

The remaining headings in square brackets match the article IDs in the English guide. Within a section, use one line for each heading, paragraph, list item, figure caption, description term, description or table cell in reading order. Keep inline tags and link destinations on the same line as their source. Translate the link text. Use the button label visible in Electron when naming a control.

Run `npm test` from the electron directory to build and check the translations. The build checks section names, block counts and inline markup. Run `npm run smoke` to check language selection, search and navigation in the app. Review changes to the meaning of existing paragraphs in every language, as the build cannot detect those.
