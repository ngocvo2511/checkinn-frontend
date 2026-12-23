declare module 'pdfmake/build/pdfmake' {
  const pdfMake: {
    addFontContainer(container: unknown): void;
    createPdf(document: Record<string, unknown>): { getBlob(): Promise<Blob> };
  };
  export default pdfMake;
}
declare module 'pdfmake/build/fonts/Roboto' {
  const container: unknown;
  export default container;
}
