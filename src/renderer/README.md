# Feature components

Keep each page, its forms and business-specific components in its feature folder.
Follow [the UI guide](ui/README.md) for naming, JSX, theme tokens and class order.

Use plain named props for data and actions. Let the feature own its markup.
Omit native prop spreads, refs, className, classNames and style by default.
Expose a styling hook only for a concrete layout need that a wrapper cannot solve.
Prefer a named option for a meaningful business choice. Move reusable controls into ui.
