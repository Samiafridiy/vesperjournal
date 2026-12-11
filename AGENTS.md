# Project architecture rules

- Store reusable strategy labels in owner-scoped rows and reference them from trades by UUID while retaining the legacy strategy text; this preserves old integrations and historical label identity.