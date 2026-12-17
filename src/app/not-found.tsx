export default function NotFound() {
  return (
    <section className="not-found-box" aria-labelledby="not-found-title">
      <p className="kicker">404</p>
      <h1 id="not-found-title">页面不存在</h1>
      <p className="deck">
        你访问的路径没有对应内容，题库与刷题记录仍然安全保存在当前浏览器本地。
      </p>
      <div className="page-actions">
        <a className="btn" href="/">
          回到首页
        </a>
        <a className="btn-ghost" href="/practice">
          开始刷题
        </a>
      </div>
    </section>
  );
}
