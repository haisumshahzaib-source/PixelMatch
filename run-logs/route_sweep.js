const fs = require('fs');
const path = require('path');

const routesDir = path.resolve('backend/routes');
const files = fs.readdirSync(routesDir).filter(f => f.endsWith('.routes.js'));
const results = [];

for (const file of files) {
  const content = fs.readFileSync(path.join(routesDir, file), 'utf8');
  const lines = content.split('\n');
  lines.forEach((line, idx) => {
    const trimmed = line.trim();
    if (trimmed.startsWith('router.') && (trimmed.includes('.get(') || trimmed.includes('.post(') || trimmed.includes('.put(') || trimmed.includes('.patch(') || trimmed.includes('.delete('))) {
      results.push({ file, line: idx + 1, code: trimmed });
    }
  });
}

console.log(`TOTAL ROUTES FOUND: ${results.length}\n`);
for (const r of results) {
  const auth = r.code.includes('authenticate') || r.code.includes('requireAdmin');
  const role = r.code.includes('requireAdmin') ? 'admin' :
               r.code.includes('isPhotographer') ? 'photographer' :
               r.code.includes('isContractor') ? 'contractor' :
               r.code.includes('isClient') ? 'client' :
               auth ? 'authenticated' : 'public';
  console.log(`${r.file.padEnd(26)} | Line ${String(r.line).padEnd(4)} | Role: ${role.padEnd(14)} | ${r.code}`);
}
