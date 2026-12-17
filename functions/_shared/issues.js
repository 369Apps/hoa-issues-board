export function publicIssue(row) {
  const up = Number(row.up) || 0;
  const down = Number(row.down) || 0;
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    up,
    down,
    net: up - down,
    example: Number(row.is_example) === 1,
  };
}

const LIST_SQL = `
  SELECT i.id, i.title, i.description, i.is_example,
    COALESCE(SUM(CASE WHEN v.value = 1 AND h.review_status = 'ok' THEN 1 ELSE 0 END), 0) AS up,
    COALESCE(SUM(CASE WHEN v.value = -1 AND h.review_status = 'ok' THEN 1 ELSE 0 END), 0) AS down
  FROM issues i
  LEFT JOIN votes v ON v.issue_id = i.id
  LEFT JOIN homes h ON h.home_key = v.home_key
  WHERE i.status = 'approved'
  GROUP BY i.id
  ORDER BY (up - down) DESC, up DESC, i.id ASC
`;

export async function listPublicIssues(db) {
  const rows = (await db.prepare(LIST_SQL).all()).results || [];
  return rows.map(publicIssue);
}

export async function votesForHome(db, homeKey) {
  const rows = (await db.prepare(
    "SELECT issue_id, value FROM votes WHERE home_key = ?"
  ).bind(homeKey).all()).results || [];
  const mine = {};
  for (const row of rows) mine[row.issue_id] = row.value;
  return mine;
}

export async function countedVotes(db, issueId) {
  const row = await db.prepare(
    `SELECT COALESCE(SUM(CASE WHEN v.value = 1 THEN 1 ELSE 0 END), 0) AS up,
            COALESCE(SUM(CASE WHEN v.value = -1 THEN 1 ELSE 0 END), 0) AS down
     FROM votes v
     JOIN homes h ON h.home_key = v.home_key
     WHERE v.issue_id = ? AND h.review_status = 'ok'`
  ).bind(issueId).first();
  const up = Number(row?.up) || 0;
  const down = Number(row?.down) || 0;
  return { up, down, net: up - down };
}
