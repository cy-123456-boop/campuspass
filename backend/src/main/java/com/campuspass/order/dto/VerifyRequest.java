package com.campuspass.order.dto;

import jakarta.validation.constraints.NotBlank;

public record VerifyRequest(
        @NotBlank(message = "不能为空")
        String ticketCode
) {
}
