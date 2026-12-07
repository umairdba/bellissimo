"use client";
export function PrintButton() {
  return <button onClick={() => window.print()} className="btn btn-solid">Download / print (PDF)</button>;
}
