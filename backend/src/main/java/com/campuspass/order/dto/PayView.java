package com.campuspass.order.dto;

import java.math.BigDecimal;

public record PayView(
        Long orderId,
        String orderNo,
        BigDecimal amount,
        String status,
        String ticketCode
) {
}
