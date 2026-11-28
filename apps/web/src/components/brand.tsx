import { AudioLines } from "lucide-react";

export function Brand() {
  return (
    <div className="brand">
      <span className="brand-mark">
        <AudioLines size={21} strokeWidth={2.3} aria-hidden="true" />
      </span>
      <span>
        Relay <span className="brand-support">Support</span>
      </span>
    </div>
  );
}
