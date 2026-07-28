import { useCallback, useState } from "react";
import { SplitView } from "@glaze/core/components";
import { SettingsSidebar } from "../components/settings-clone/SettingsSidebar";
import { NavProvider } from "../components/settings-clone/nav";
import { MergePane } from "../components/settings-clone/MergePane";
import { SplitPane } from "../components/settings-clone/SplitPane";
import { OrganizePane } from "../components/settings-clone/OrganizePane";
import { JpgToPdfPane } from "../components/settings-clone/ScanPane";
import { CompressPane } from "../components/settings-clone/CompressPane";
import { RepairPane } from "../components/settings-clone/RepairPane";
import { PdfToJpgPane } from "../components/settings-clone/PdfToJpgPane";
import { ImageConvertPane } from "../components/settings-clone/ImageConvertPane";
import { HtmlToPdfPane } from "../components/settings-clone/HtmlToPdfPane";
import { RotatePane, PageNumbersPane, WatermarkPane, CropPane } from "../components/settings-clone/edit-tools";
import { FormsPane } from "../components/settings-clone/FormsPane";
import { ExcelToPdfPane, WordToPdfPane } from "../components/settings-clone/office-tools";
import { PdfToPptxPane } from "../components/settings-clone/PdfToPptxPane";
import { ProtectPane, UnlockPane } from "../components/settings-clone/security-tools";
import {
  TrimVideoPane,
  CropVideoPane,
  CompressVideoPane,
  ConvertVideoPane,
  ExtractAudioPane,
  VideoToGifPane,
} from "../components/settings-clone/video-tools";
import { ToolPlaceholder } from "../components/settings-clone/ToolPlaceholder";

/**
 * A recreation of the macOS System Settings window. The native `SplitView`
 * supplies the window chrome (vibrancy sidebar, hairline divider, rounded
 * corners, traffic-light inset); the sidebar navigates between hand-built panes.
 */
export function SettingsCloneView() {
  // A browser-style history stack so the toolbar back/forward arrows work.
  const [nav, setNav] = useState<{ stack: string[]; idx: number }>({ stack: ["Merge PDF"], idx: 0 });
  const page = nav.stack[nav.idx];

  const navigate = useCallback((next: string) => {
    setNav((s) => {
      if (s.stack[s.idx] === next) {
        return s;
      }
      const stack = s.stack.slice(0, s.idx + 1).concat(next);
      return { stack, idx: stack.length - 1 };
    });
  }, []);
  const goBack = useCallback(() => setNav((s) => (s.idx > 0 ? { ...s, idx: s.idx - 1 } : s)), []);
  const goForward = useCallback(
    () => setNav((s) => (s.idx < s.stack.length - 1 ? { ...s, idx: s.idx + 1 } : s)),
    [],
  );

  // A pane may register a step-back handler (e.g. return from its result screen
  // to the tool's start) that the toolbar Back arrow runs before page history.
  const [paneBack, setPaneBack] = useState<(() => void) | null>(null);
  const registerBack = useCallback((h: (() => void) | null) => setPaneBack(() => h), []);

  return (
    <NavProvider
      value={{
        canGoBack: nav.idx > 0,
        canGoForward: nav.idx < nav.stack.length - 1,
        goBack,
        goForward,
        navigate,
        paneBack,
        registerBack,
      }}
    >
      {/* Hide the panel divider (the dark hairline between sidebar and content). */}
      <div
        className="h-full w-full"
        style={{
          ["--panel-border" as string]: "transparent",
          ["--panel-border-hover" as string]: "transparent",
        }}
      >
        <SplitView
          storageKey="settings-clone"
          sidebarSize={{ default: 216, min: 216, max: 216 }}
          sidebar={<SettingsSidebar selected={page} onSelect={navigate} />}
        >
          {renderPage(page)}
        </SplitView>
      </div>
    </NavProvider>
  );
}

function renderPage(page: string) {
  switch (page) {
    case "Merge PDF":
      return <MergePane />;
    case "Split PDF":
      return <SplitPane />;
    case "Organize PDF":
      return <OrganizePane />;
    case "Compress PDF":
      return <CompressPane />;
    case "Repair PDF":
      return <RepairPane />;
    case "PDF to Images":
      return <PdfToJpgPane />;
    case "Create PDF":
      return <JpgToPdfPane />;
    case "Convert Image":
      return <ImageConvertPane />;
    case "HTML to PDF":
      return <HtmlToPdfPane />;
    case "Rotate PDF":
      return <RotatePane />;
    case "Page numbers":
      return <PageNumbersPane />;
    case "Watermark":
      return <WatermarkPane />;
    case "Crop PDF":
      return <CropPane />;
    case "PDF Forms":
      return <FormsPane />;
    case "Excel to PDF":
      return <ExcelToPdfPane />;
    case "Word to PDF":
      return <WordToPdfPane />;
    case "PDF to PowerPoint":
      return <PdfToPptxPane />;
    case "Protect PDF":
      return <ProtectPane />;
    case "Unlock PDF":
      return <UnlockPane />;
    case "Trim Video":
      return <TrimVideoPane />;
    case "Crop Video":
      return <CropVideoPane />;
    case "Compress Video":
      return <CompressVideoPane />;
    case "Convert Video":
      return <ConvertVideoPane />;
    case "Extract Audio":
      return <ExtractAudioPane />;
    case "Video to GIF":
      return <VideoToGifPane />;
    default:
      return <ToolPlaceholder title={page} />;
  }
}
