import type { Metadata } from "next";
import { AuthProvider } from "@/auth/auth";
import Header from "@/components/Header";
import Footer from "@/components/Footer";
import "./globals.css";

export const metadata: Metadata = {
  title: "Nest Watch",
  description: "A website for all your building and zipcode loopup",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <AuthProvider>  
        <Header />
        {children}
        <Footer />
        </AuthProvider>
      </body>
    </html>
  );
}
