import { Children, cloneElement, useId, type ReactElement, type ReactNode } from "react";
import { cn } from "@/lib/utils";
import { Label } from "./label";

type ControlProps = {
  id?: string;
  required?: boolean;
  "aria-invalid"?: boolean;
  "aria-describedby"?: string;
};

type FieldProps = {
  label?: ReactNode;
  hint?: ReactNode;
  error?: ReactNode;
  required?: boolean;
  className?: string;
  children: ReactElement<ControlProps>;
};

export function Field({ label, hint, error, required, className, children }: FieldProps) {
  const autoId = useId();
  const child = Children.only(children);
  const id = child.props.id ?? autoId;
  const messageId = `${id}-message`;
  const message = error || hint;

  return (
    <div className={cn("flex flex-col gap-1.5", className)}>
      {label && (
        <Label htmlFor={id} required={required}>
          {label}
        </Label>
      )}
      {cloneElement(child, {
        id,
        required,
        "aria-invalid": error ? true : undefined,
        "aria-describedby": message ? messageId : undefined,
      })}
      {message && (
        <p
          id={messageId}
          className={cn("text-xs", error ? "text-danger" : "text-muted-foreground")}
        >
          {message}
        </p>
      )}
    </div>
  );
}
