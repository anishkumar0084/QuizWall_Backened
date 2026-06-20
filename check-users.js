const { Client } = require('pg');
require('dotenv').config();

const client = new Client({
  connectionString: process.env.DATABASE_URL
});

async function main() {
  await client.connect();
  console.log("Connected to database.");

  // Fetch all text/character and UUID columns in public schema
  const columnsRes = await client.query(`
    SELECT table_name, column_name, data_type 
    FROM information_schema.columns 
    WHERE table_schema = 'public' 
      AND (data_type LIKE '%char%' OR data_type LIKE '%text%' OR data_type = 'uuid')
  `);

  console.log(`Searching across ${columnsRes.rows.length} columns...`);

  for (const row of columnsRes.rows) {
    const { table_name, column_name, data_type } = row;
    try {
      let queryStr = '';
      if (data_type === 'uuid') {
        // Since UUID columns require valid UUID syntax, we cast them to text for wildcard searching
        queryStr = \`SELECT * FROM "\${table_name}" WHERE "\${column_name}"::text LIKE '%8d5811f5%'\`;
      } else {
        queryStr = \`SELECT * FROM "\${table_name}" WHERE "\${column_name}" LIKE '%8d5811f5%'\`;
      }

      const res = await client.query(queryStr);
      if (res.rows.length > 0) {
        console.log(`FOUND in table: ${table_name}, column: ${column_name} (${data_type})`);
        console.log(res.rows);
      }
    } catch (err) {
      // Ignore query errors for specific columns
    }
  }

  await client.end();
  console.log("Search finished.");
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
