import FeatureGrid from './components/FeatureGrid.jsx';
import GlassNavbar from './components/GlassNavbar.jsx';
import HeroSection from './components/HeroSection.jsx';
import InteractivePreview from './components/InteractivePreview.jsx';

export default function App() {
  return (
    <div className="min-h-screen bg-[#040506] text-white selection:bg-[#452324] selection:text-white">
      <GlassNavbar />
      <main>
        <HeroSection />
        <InteractivePreview />
        <FeatureGrid />

        {/* Module W2 (Deepak Half B) sections attach cleanly below */}
        <div id="guardrails" />
        <div id="benchmarks" />
        <div id="install" />
      </main>
    </div>
  );
}
