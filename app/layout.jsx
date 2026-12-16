import './globals.css';

export const metadata = { title: 'FxMonitor', description: '实时行情与交易终端' };

export default function RootLayout({ children }) {
  return <html lang="zh-CN"><body>{children}</body></html>;
}
