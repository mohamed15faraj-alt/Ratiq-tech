import { AllCategoriesDrawer } from './components/AllCategoriesDrawer';
import { CartDrawer } from './components/CartDrawer';
import { Footer } from './components/Footer';
import { Header } from './components/Header';
import { SearchOverlay } from './components/SearchOverlay';
import { WishlistDrawer } from './components/WishlistDrawer';
import { StoreProvider, useStore } from './context/StoreContext';
import { AccountPage } from './pages/AccountPage';
import { AuthPage } from './pages/AuthPage';
import { CatalogPage } from './pages/CatalogPage';
import { CheckoutPage } from './pages/CheckoutPage';
import { LandingPage } from './pages/LandingPage';
import { ProductDetailPage } from './pages/ProductDetailPage';
// Commented out per launch decision (Custom PC sales paused for launch):
// import { PcBuilderPage } from './pages/PcBuilderPage';

function StorefrontShell() {
  const { activePage, showAuthGate, toast, isRestoringSession } = useStore();

  // Neutral boot screen while the session cookie is being verified on a
  // direct /checkout load. Prevents flashing the checkout to guests or the
  // login gate to signed-in customers.
  if (isRestoringSession && activePage === 'checkout') {
    return (
      <div className="min-h-screen flex items-center justify-center bg-canvas text-ink-secondary">
        <div
          role="status"
          aria-live="polite"
          className="flex items-center gap-2 text-xs font-semibold"
        >
          <span className="w-4 h-4 rounded-full border-2 border-hairline border-t-accent animate-spin" />
          <span>Loading…</span>
        </div>
      </div>
    );
  }

  if (showAuthGate) {
    return (
      <>
        <AuthPage />
        {toast && (
          <div
            role="status"
            aria-live="polite"
            className="fixed bottom-5 end-5 z-50 px-4 py-2.5 rounded-md bg-ink-primary text-canvas text-xs font-semibold shadow-lg"
          >
            {toast}
          </div>
        )}
      </>
    );
  }

  return (
    <div className="min-h-screen flex flex-col bg-canvas text-ink-primary transition-colors duration-150">
      <Header />

      <div className="flex-1">
        {activePage === 'home' && <LandingPage />}
        {activePage === 'catalog' && <CatalogPage />}
        {activePage === 'product' && <ProductDetailPage />}
        {activePage === 'checkout' && <CheckoutPage />}
        {/* Order History is accessed inside AccountPage Settings & Order History tab */}
        {(activePage === 'account' || activePage === 'orders') && <AccountPage />}
        {/* Commented out per launch decision (Custom PC Builder preserved in src/pages/PcBuilderPage.tsx):
        {activePage === 'pc-builder' && <PcBuilderPage />}
        */}
      </div>

      <Footer />
      <AllCategoriesDrawer />
      <WishlistDrawer />
      <SearchOverlay />
      <CartDrawer />

      {/* Subtle Toast Confirmation */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 end-5 z-50 px-4 py-2.5 rounded-md bg-ink-primary text-canvas text-xs font-semibold shadow-lg"
        >
          {toast}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <StoreProvider>
      <StorefrontShell />
    </StoreProvider>
  );
}
