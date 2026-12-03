import { toast } from "@/hooks/use-toast";

/** Force-download a remote file to the user's device. */
export const downloadFile = async (url: string, filename?: string) => {
  try {
    const res = await fetch(url, { cache: "force-cache" });
    const blob = await res.blob();
    const blobUrl = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = blobUrl;
    a.download = filename || url.split("/").pop()?.split("?")[0] || "download";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(blobUrl), 1000);
    toast({ title: "Saved to device" });
  } catch {
    window.open(url, "_blank");
    toast({ title: "Opened in new tab — long-press to save" });
  }
};

/** Copy the actual image bytes to the clipboard (not just the URL). */
export const copyImageToClipboard = async (url: string) => {
  try {
    const res = await fetch(url, { cache: "force-cache" });
    const srcBlob = await res.blob();
    // createImageBitmap handles decoding without CORS canvas-taint issues
    const bmp = await createImageBitmap(srcBlob);
    const canvas = document.createElement("canvas");
    canvas.width = bmp.width;
    canvas.height = bmp.height;
    canvas.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close();
    const pngBlob = await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(b => (b ? resolve(b) : reject(new Error("encode"))), "image/png")
    );
    await navigator.clipboard.write([new ClipboardItem({ "image/png": pngBlob })]);
    toast({ title: "Image copied" });
  } catch {
    try {
      await navigator.clipboard.writeText(url);
      toast({ title: "Link copied" });
    } catch {
      toast({ title: "Copy failed", variant: "destructive" });
    }
  }
};
