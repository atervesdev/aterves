import {
  forwardRef,
  type InputHTMLAttributes,
  type SelectHTMLAttributes,
  type TextareaHTMLAttributes,
} from "react";
import { cn } from "./cn";

export interface InputProps
  extends Omit<InputHTMLAttributes<HTMLInputElement>, "size"> {
  size?: "xs" | "sm" | "md";
  mono?: boolean;
}

const INPUT_SIZES = {
  xs: "h-7 px-2 text-[11px]",
  sm: "h-8 px-2.5 text-[11.5px]",
  md: "h-9 px-3 text-[13px]",
};

export const Input = forwardRef<HTMLInputElement, InputProps>(function Input(
  { size = "md", mono = false, className, ...rest },
  ref
) {
  return (
    <input
      ref={ref}
      className={cn(
        "atelier-input border border-rule-strong bg-elevated text-ink-primary font-light outline-none placeholder:text-ink-faint",
        INPUT_SIZES[size],
        mono && "font-mono-tech",
        className
      )}
      {...rest}
    />
  );
});

export interface TextareaProps
  extends TextareaHTMLAttributes<HTMLTextAreaElement> {
  mono?: boolean;
}

export const Textarea = forwardRef<HTMLTextAreaElement, TextareaProps>(
  function Textarea({ mono = false, className, ...rest }, ref) {
    return (
      <textarea
        ref={ref}
        className={cn(
          "atelier-input w-full p-3 border border-rule-strong bg-elevated text-ink-primary text-[12px] font-light leading-relaxed outline-none resize-none placeholder:text-ink-faint",
          mono && "font-mono-tech",
          className
        )}
        {...rest}
      />
    );
  }
);

export interface SelectProps
  extends Omit<SelectHTMLAttributes<HTMLSelectElement>, "size"> {
  size?: "sm" | "md";
}

export const Select = forwardRef<HTMLSelectElement, SelectProps>(
  function Select({ size = "sm", className, children, ...rest }, ref) {
    return (
      <select
        ref={ref}
        className={cn(
          "atelier-input w-full border border-rule-strong bg-elevated text-ink-primary font-light outline-none",
          size === "sm" ? "h-8 px-2 text-[11.5px]" : "h-9 px-2.5 text-[12.5px]",
          className
        )}
        {...rest}
      >
        {children}
      </select>
    );
  }
);
