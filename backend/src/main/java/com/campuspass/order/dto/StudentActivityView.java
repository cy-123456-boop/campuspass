package com.campuspass.order.dto;

import java.time.LocalDateTime;

public record StudentActivityView(
        Long activityId,
        String title,
        String location,
        LocalDateTime startTime,
        LocalDateTime endTime,
        Long orderId,
        String orderNo,
        String orderStatus,
        Long ticketTypeId,
        String ticketTypeName,
        String ticketCode,
        String ticketStatus,
        String refundStatus,
        String group,
        LocalDateTime checkedAt
) {
}
