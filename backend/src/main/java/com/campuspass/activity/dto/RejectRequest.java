package com.campuspass.activity.dto;

import jakarta.validation.constraints.NotBlank;
import jakarta.validation.constraints.Size;

public record RejectRequest(
        @NotBlank(message = "不能为空")
        @Size(max = 200, message = "长度不能超过 200")
        String reason
) {
}
