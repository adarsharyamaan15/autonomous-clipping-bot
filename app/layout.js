import "./style.css";
export const metadata = {
  title: "Studio",
  description: "A local video workspace",
};
export default function Layout({ children }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
