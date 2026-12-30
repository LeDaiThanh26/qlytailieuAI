package com.example.qlytailieuAI.qlytailieuAI.configuration;

import com.example.qlytailieuAI.qlytailieuAI.constant.PredefinedRole;
import com.example.qlytailieuAI.qlytailieuAI.entity.Role;
import com.example.qlytailieuAI.qlytailieuAI.entity.User;
import com.example.qlytailieuAI.qlytailieuAI.repository.RoleRepository;
import com.example.qlytailieuAI.qlytailieuAI.repository.UserRepository;
import lombok.AccessLevel;
import lombok.RequiredArgsConstructor;
import lombok.experimental.FieldDefaults;
import lombok.extern.slf4j.Slf4j;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.security.crypto.password.PasswordEncoder;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDateTime;
import java.util.Optional;

@Slf4j
@Component
@RequiredArgsConstructor
@FieldDefaults(level = AccessLevel.PRIVATE, makeFinal = true)
public class DataInitializer implements ApplicationRunner {

    RoleRepository roleRepository;
    UserRepository userRepository;
    PasswordEncoder passwordEncoder;

    @Override
    @Transactional
    public void run(ApplicationArguments args) {
        // 1. Đảm bảo vai trò USER tồn tại
        Role userRole = roleRepository.findByNameIgnoreCase(PredefinedRole.USER_ROLE)
                .orElseGet(() -> {
                    log.info("[INIT] Khởi tạo vai trò USER");
                    return roleRepository.save(Role.builder()
                            .name(PredefinedRole.USER_ROLE)
                            .description("Người dùng thông thường")
                            .build());
                });

        // 2. Đảm bảo vai trò ADMIN tồn tại
        Role adminRole = roleRepository.findByNameIgnoreCase(PredefinedRole.ADMIN_ROLE)
                .orElseGet(() -> {
                    log.info("[INIT] Khởi tạo vai trò ADMIN");
                    return roleRepository.save(Role.builder()
                            .name(PredefinedRole.ADMIN_ROLE)
                            .description("Quản trị viên hệ thống")
                            .build());
                });

        // 3. Khởi tạo tài khoản ADMIN mặc định nếu chưa có
        String defaultAdminEmail = "admin@docai.vn";
        Optional<User> existingUser = userRepository.findByEmailIgnoreCase(defaultAdminEmail);

        if (existingUser.isPresent()) {
            User user = existingUser.get();
            if (user.getRole() == null || !PredefinedRole.ADMIN_ROLE.equalsIgnoreCase(user.getRole().getName())) {
                user.setRole(adminRole);
                user.setStatus("ACTIVE");
                user.setUpdatedAt(LocalDateTime.now());
                userRepository.save(user);
                log.info("[INIT] Đã gán quyền ADMIN cho tài khoản tồn tại: {}", defaultAdminEmail);
            }
        } else if (!userRepository.existsByRole_NameIgnoreCase(PredefinedRole.ADMIN_ROLE)) {
            String envAdminPassword = System.getenv("ADMIN_INITIAL_PASSWORD");
            boolean customAdminPassword = envAdminPassword != null && !envAdminPassword.isBlank();
            String adminPassword = customAdminPassword ? envAdminPassword : "admin123";
            User defaultAdmin = User.builder()
                    .email(defaultAdminEmail)
                    .fullName("Quản trị viên")
                    .password(passwordEncoder.encode(adminPassword))
                    .role(adminRole)
                    .status("ACTIVE")
                    .createdAt(LocalDateTime.now())
                    .updatedAt(LocalDateTime.now())
                    .build();

            userRepository.save(defaultAdmin);

            log.info("=================================================================");
            log.info("[INIT] ĐÃ KHỞI TẠO TÀI KHOẢN ADMIN MẶC ĐỊNH THÀNH CÔNG:");
            log.info("       - Email:    {}", defaultAdminEmail);
            if (customAdminPassword) {
                log.info("       - Mật khẩu: lấy từ biến môi trường ADMIN_INITIAL_PASSWORD");
            } else {
                log.warn("       - Mật khẩu: admin123 (MẶC ĐỊNH, hãy đổi ngay hoặc đặt ADMIN_INITIAL_PASSWORD)");
            }
            log.info("       - Vai trò:  ADMIN");
            log.info("=================================================================");
        }
    }
}
