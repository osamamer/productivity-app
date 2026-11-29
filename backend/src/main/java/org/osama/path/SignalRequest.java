package org.osama.path;

import org.osama.path.scoring.SignalCombine;

import java.util.List;

/** A whole signal: how inputs combine, and its inputs (none yet is allowed). */
public record SignalRequest(SignalCombine combineMethod, List<SignalInputRequest> inputs) {
}
