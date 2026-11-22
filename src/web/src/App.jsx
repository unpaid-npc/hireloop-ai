import FeatureGrid from './components/FeatureGrid.jsx';
import Footer from './components/Footer.jsx';
import GlassNavbar from './components/GlassNavbar.jsx';
import GuardrailsAndBenchmarks from './components/GuardrailsAndBenchmarks.jsx';
import HeroSection from './components/HeroSection.jsx';
import InstallSection from './components/InstallSection.jsx';
import InteractivePreview from './components/InteractivePreview.jsx';
import SupportedPortals from './components/SupportedPortals.jsx';

export default function App() {
  return (
    <div className="min-h-screen bg-[#040506] text-white selection:bg-[#452324] selection:text-white">
      <GlassNavbar />
      <main>
        <HeroSection />
        <InteractivePreview />
        <FeatureGrid />
        <GuardrailsAndBenchmarks />
        <SupportedPortals />
        <InstallSection />
      </main>
      <Footer />
    </div>
  );
}
