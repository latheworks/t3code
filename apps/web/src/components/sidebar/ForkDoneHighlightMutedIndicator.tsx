/** Fork: done-highlight mute. Marks a row whose finished runs leave no Done highlight. */
import { T, useGT } from "gt-react";
import { BellOffIcon } from "lucide-react";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";

export function DoneHighlightMutedIndicator() {
  const gt = useGT();
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            role="img"
            aria-label={gt("Not highlighted when done")}
            className="inline-flex shrink-0 items-center text-muted-foreground/65"
          />
        }
      >
        <BellOffIcon aria-hidden className="size-3" />
      </TooltipTrigger>
      <TooltipPopup side="top">
        <T>Not highlighted when done</T>
      </TooltipPopup>
    </Tooltip>
  );
}
