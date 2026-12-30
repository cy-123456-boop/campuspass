package com.campuspass.order;

/**
 * 票状态机：VALID → USED（核销） / VOID（退款作废）。
 */
public final class TicketStatus {

    public static final String VALID = "VALID";
    public static final String USED = "USED";
    public static final String VOID = "VOID";

    private TicketStatus() {
    }
}
