/**
 * Paperbone App Template
 * 
 * This is a template for Paperbone applications.
 * Copy this folder to create a new app using:
 * npm run scaffold -- <app-name>
 */

import { useState } from 'react';

function App() {
  const [count, setCount] = useState(0);

  return (
    <div style={{ padding: '20px' }}>
      <h1>Paperbone App Template</h1>
      <p>Count: {count}</p>
      <button onClick={() => setCount(count + 1)}>Increment</button>
    </div>
  );
}

// main.tsx owns mounting, so the component is only exported here
export default App;
