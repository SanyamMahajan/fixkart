import React, { useCallback, useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter, Navigate, Route, Routes } from "react-router-dom";
import "@fontsource-variable/inter";
import "./styles.css";
import { api, AuthContext, Session } from "./api";
import { Layout, Logo, PublicShell } from "./Layout";
import { Login, Register } from "./Auth";
import { Landing } from "./Landing";
import { applyTheme, initialTheme } from "./theme";
import { VendorDashboard } from "./Vendor";

applyTheme(initialTheme());
import { Chat } from "./Chat";
import { Browse, ProductDetail } from "./Buyer";
import { RfqDetail, RfqList } from "./Rfq";
import { VendorProducts, VendorProfile } from "./Vendor";
import { AdminActivity, AdminCategories, AdminOverview, AdminProducts, AdminRfqs, AdminUsers, AdminVendors } from "./Admin";

function App() {
  const [session, setSession] = useState<Session | null>(null);
  const refresh = useCallback(async () => setSession(await api<Session>("/api/me")), []);
  useEffect(() => {
    refresh();
  }, [refresh]);
  if (!session) return <div className="splash"><Logo large /></div>;

  const role = session.user?.role;
  const home = role === "admin" ? "/admin" : "/";
  return (
    <AuthContext.Provider value={{ session, refresh }}>
      <BrowserRouter>
        {!session.user ? (
          <Routes>
            <Route path="/" element={<Landing />} />
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
            <Route element={<PublicShell />}>
              <Route path="/product/:id" element={<ProductDetail />} />
            </Route>
            <Route path="*" element={<Navigate to="/" replace />} />
          </Routes>
        ) : (
          <Routes>
            <Route element={<Layout />}>
              <Route path="/" element={role === "admin" ? <Navigate to="/admin" replace /> : <Chat />} />
              <Route path="/c/:id" element={<Chat />} />
              <Route path="/browse" element={<Browse />} />
              <Route path="/product/:id" element={<ProductDetail />} />
              <Route path="/rfqs" element={<RfqList />} />
              <Route path="/rfqs/:id" element={<RfqDetail />} />
              <Route path="/dashboard" element={<VendorDashboard />} />
              <Route path="/products" element={<VendorProducts />} />
              <Route path="/profile" element={<VendorProfile />} />
              <Route path="/admin" element={<AdminOverview />} />
              <Route path="/admin/vendors" element={<AdminVendors />} />
              <Route path="/admin/users" element={<AdminUsers />} />
              <Route path="/admin/products" element={<AdminProducts />} />
              <Route path="/admin/categories" element={<AdminCategories />} />
              <Route path="/admin/rfqs" element={<AdminRfqs />} />
              <Route path="/admin/activity" element={<AdminActivity />} />
              <Route path="*" element={<Navigate to={home} replace />} />
            </Route>
          </Routes>
        )}
      </BrowserRouter>
    </AuthContext.Provider>
  );
}

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>,
);
