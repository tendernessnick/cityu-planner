import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import App from './App'
import { loadDirectory, readLocal, prepareLocal } from './domain/storage'
import './styles/base.css'
import './styles/workspace.css'
import './styles/dialog.css'
import './styles/responsive.css'
import './styles/credits.css'
import './styles/harbour.css'
const root = createRoot(document.getElementById('root')!)
function BootError() {
  const [retry, setRetry] = useState(false)
  return (
    <main className="boot">
      <div className="glass">
        <h1>暂时无法打开专业目录</h1>
        <p>
          {location.protocol === 'file:'
            ? '请通过项目的本地启动入口打开网页。'
            : '请检查网络，或联系维护者确认专业索引已发布。'}
        </p>
        <button
          className="primary"
          disabled={retry}
          onClick={() => {
            setRetry(true)
            location.reload()
          }}
        >
          重新加载
        </button>
      </div>
    </main>
  )
}
Promise.all([loadDirectory(), readLocal()])
  .then(([directory, initial]) =>
    root.render(
      <App directory={directory} initial={{ ...initial, state: prepareLocal(directory, initial.state) }} />,
    ),
  )
  .catch(() => root.render(<BootError />))
