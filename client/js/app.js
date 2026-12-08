fetch('/api/health')
  .then(r => r.json())
  .then(() => document.getElementById('status').textContent = 'Server connected')
  .catch(() => document.getElementById('status').textContent = 'Server connect nahi hua');