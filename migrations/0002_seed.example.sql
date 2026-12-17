-- EXAMPLE DATA ONLY.
-- These rows are samples so a new board is not empty.
-- They are not a real neighborhood. Hide them in the admin page, or delete them, once you add real issues.
-- is_example = 1 marks every row as sample data.

INSERT OR IGNORE INTO issues (id, title, description, status, is_example, source_note) VALUES
  (1, 'Example: Repaint the playground', 'Example issue. Hide this once you add a real one.', 'approved', 1, 'Example seed data'),
  (2, 'Example: Fix the street light on Maple Street', 'Example issue about a street that exists only in the sample config.', 'approved', 1, 'Example seed data'),
  (3, 'Example: Add a bench near the mailboxes', 'Example issue. Neighbors would vote this up or down.', 'approved', 1, 'Example seed data'),
  (4, 'Example: Trim the trees along Oak Avenue', 'Example issue. Oak Avenue is a sample street, not a real one.', 'approved', 1, 'Example seed data'),
  (5, 'Example: Repair the walking path', 'Example issue. Safe to hide from the admin page.', 'approved', 1, 'Example seed data');
